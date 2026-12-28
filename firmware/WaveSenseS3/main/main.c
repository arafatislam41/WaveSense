/* WaveSense S3. USB commands are never echoed. WiFi credentials are stored only
 * in the device's wavesense namespace after the AP supplies an IPv4 address. */
#include <string.h>
#include <stdio.h>
#include <math.h>
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/queue.h"
#include "esp_wifi.h"
#include "esp_event.h"
#include "esp_timer.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "nvs_flash.h"
#include "nvs.h"
#include "driver/uart.h"
#include "driver/usb_serial_jtag.h"
#include "ping/ping_sock.h"

#define VERSION "1.1.0-beta.1"
#define CHANNELS 32
typedef struct { int8_t iq[CHANNELS*2], rssi; } sample_t;
typedef struct { uint8_t ssid[32], password[64]; } credentials_t;
typedef struct { char data[224]; size_t len; bool discard; } input_t;
static credentials_t cred;
static nvs_handle_t store;
static esp_netif_t *sta;
static QueueHandle_t samples;
static esp_ping_handle_t ping;
static portMUX_TYPE lock = portMUX_INITIALIZER_UNLOCKED;
static bool active, running, pending, usb, saved;
static uint8_t ap[6];
static int64_t retry_at, last_frame, next_health;
static uint32_t seq;
static const char *state = "NEED_WIFI";
static int64_t now_ms(void) { return esp_timer_get_time()/1000; }

static void send_line(const char *s) {
    size_t n = strlen(s);
    uart_write_bytes(UART_NUM_0, s, n);
    if (usb && usb_serial_jtag_is_connected())
        usb_serial_jtag_write_bytes(s, n, pdMS_TO_TICKS(5));
}
static void status(const char *s) {
    char line[100];
    snprintf(line, sizeof line, "WS1,S,ESP32-S3," VERSION ",%s\n", s);
    send_line(line);
}
// Called from the WiFi task. Keep work bounded and never wait for the consumer.
static void receive(void *ctx, wifi_csi_info_t *info) {
    if (!info || !info->buf || info->len < 128 || info->rx_ctrl.cwb ||
        info->rx_ctrl.rx_state || info->rx_ctrl.sig_mode > 1) return;
    portENTER_CRITICAL(&lock);
    bool match = active && !memcmp(ap, info->mac, 6);
    portEXIT_CRITICAL(&lock);
    if (!match) return;
    sample_t sample = {.rssi = info->rx_ctrl.rssi};
    // LLTF HT20 bins -20..-5, +5..+20. Never use DC or the invalid first word.
    memcpy(sample.iq, info->buf + 2*(64-20), 32);
    memcpy(sample.iq + 32, info->buf + 2*5, 32);
    xQueueSend(samples, &sample, 0);
}
static void stop_stream(void) {
    portENTER_CRITICAL(&lock);
    active = false;
    portEXIT_CRITICAL(&lock);
    esp_wifi_set_csi(false);
    if (ping) {
        esp_ping_stop(ping);
        esp_ping_delete_session(ping);
        ping = NULL;
    }
    xQueueReset(samples);
    last_frame = 0;
}
static void join(void) {
    if (running) {
        stop_stream();
        esp_wifi_stop();
        running = false;
    }
    if (!cred.ssid[0]) { state = "NEED_WIFI"; return; }
    wifi_config_t config = {0};
    memcpy(config.sta.ssid, cred.ssid, sizeof cred.ssid);
    memcpy(config.sta.password, cred.password, sizeof cred.password);
    config.sta.threshold.authmode = WIFI_AUTH_WPA2_PSK;
    config.sta.pmf_cfg.capable = true;
    config.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;
    if (esp_wifi_set_config(WIFI_IF_STA, &config) != ESP_OK || esp_wifi_start() != ESP_OK) {
        state = "WIFI_ERROR"; return;
    }
    running = true;
    esp_wifi_set_ps(WIFI_PS_NONE);
    esp_wifi_set_bandwidth(WIFI_IF_STA, WIFI_BW_HT20);
    esp_wifi_connect();
    retry_at = now_ms() + 12000;
    state = "CONNECTING";
}
static void health(int64_t now) {
    if (!running) return;
    wifi_ap_record_t record;
    esp_netif_ip_info_t ip;
    if (esp_wifi_sta_get_ap_info(&record) != ESP_OK ||
        esp_netif_get_ip_info(sta, &ip) != ESP_OK || !ip.ip.addr || !ip.gw.addr) {
        if (active) { stop_stream(); retry_at = now; }
        if (now >= retry_at) {
            esp_wifi_connect();
            state = "RETRY";
            retry_at = now + 10000;
        }
        return;
    }
    if (pending) {
        saved = nvs_set_blob(store, "network", &cred, sizeof cred) == ESP_OK &&
                nvs_commit(store) == ESP_OK;
        pending = false;
        if (!saved) status("SAVE_ERROR");
    }
    if (active && memcmp(ap, record.bssid, 6)) stop_stream();
    if (!active) {
        wifi_csi_config_t csi = {.lltf_en = true, .htltf_en = false, .stbc_htltf2_en = false,
            .ltf_merge_en = false, .channel_filter_en = false, .manu_scale = false};
        if (esp_wifi_set_csi_config(&csi) != ESP_OK ||
            esp_wifi_set_csi_rx_cb(receive, NULL) != ESP_OK ||
            esp_wifi_set_csi(true) != ESP_OK) { state = "CSI_ERROR"; return; }
        portENTER_CRITICAL(&lock);
        memcpy(ap, record.bssid, 6);
        active = true;
        portEXIT_CRITICAL(&lock);
        esp_ping_config_t p = ESP_PING_DEFAULT_CONFIG();
        esp_ping_callbacks_t cb = {0};
        p.count = ESP_PING_COUNT_INFINITE;
        p.interval_ms = 20;
        p.timeout_ms = 80;
        p.target_addr.type = ESP_IPADDR_TYPE_V4;
        p.target_addr.u_addr.ip4.addr = ip.gw.addr;
        if (esp_ping_new_session(&p, &cb, &ping) == ESP_OK) esp_ping_start(ping);
    }
    state = last_frame && now - last_frame < 1000 ? "ONLINE" : "NO_CSI";
}
static int nibble(char c) {
    if (c >= '0' && c <= '9') return c-'0';
    if (c >= 'a' && c <= 'f') return c-'a'+10;
    return -1;
}
static bool decode(const char *s, uint8_t *dest, int min, int max) {
    int len = strlen(s);
    if (len < min*2 || len > max*2 || len%2) return false;
    for (int i=0; i<len; i+=2) {
        int a = nibble(s[i]), b = nibble(s[i+1]);
        if (a<0 || b<0 || !(a|b)) return false;
        dest[i/2] = a*16+b;
    }
    return true;
}
static void command(char *s) {
    if (!strcmp(s, "WS1,FORGET")) {
        esp_err_t err = nvs_erase_key(store, "network");
        if ((err != ESP_OK && err != ESP_ERR_NVS_NOT_FOUND) || nvs_commit(store) != ESP_OK) {
            status("SAVE_ERROR"); return;
        }
        memset(&cred, 0, sizeof cred);
        pending = false;
    } else if (!strncmp(s, "WS1,WIFI,", 9)) {
        char *sep = strchr(s+9, ',');
        credentials_t next = {0};
        if (!sep) return;
        *sep++ = 0;
        if (!decode(s+9, next.ssid, 1, 32) || !decode(sep, next.password, 8, 63)) {
            status("BAD_WIFI"); return;
        }
        cred = next;
        pending = true;
    } else return;
    join();
    status(state);
}
static void feed(input_t *in, uint8_t *buf, int n) {
    for (int i=0; i<n; ++i) {
        if (buf[i]=='\n') {
            if (!in->discard) { in->data[in->len]=0; command(in->data); }
            memset(in, 0, sizeof *in);
        } else if (buf[i]!='\r') {
            if (!buf[i] || in->len >= sizeof in->data-1) in->discard = true;
            else in->data[in->len++] = buf[i];
        }
    }
}
static void frame(int64_t now) {
    sample_t s;
    float amp[CHANNELS] = {0};
    int n=0, rssi=0;
    while (n<24 && xQueueReceive(samples, &s, 0)) {
        rssi += s.rssi;
        for (int i=0; i<CHANNELS; ++i) {
            int a=s.iq[2*i], b=s.iq[2*i+1];
            amp[i]+=sqrtf(a*a+b*b);
        }
        n++;
    }
    if (!n) return;
    char line[256];
    int len = snprintf(line, sizeof line, "WS1,F,%lu,%lu,%d,%d",
        (unsigned long)seq++, (unsigned long)(uint32_t)now, rssi/n, n);
    for (int i=0; i<CHANNELS; ++i)
        len += snprintf(line+len, sizeof line-len, ",%d", (int)(100*amp[i]/n+0.5f));
    strcpy(line+len, "\n");
    send_line(line);
    last_frame = now;
}
static void run(void *arg) {
    static input_t serial[2];
    uint8_t buf[256];
    uart_config_t conf = {.baud_rate=115200,.data_bits=UART_DATA_8_BITS,.parity=UART_PARITY_DISABLE,
        .stop_bits=UART_STOP_BITS_1,.flow_ctrl=UART_HW_FLOWCTRL_DISABLE,.source_clk=UART_SCLK_DEFAULT};
    ESP_ERROR_CHECK(uart_param_config(UART_NUM_0, &conf));
    ESP_ERROR_CHECK(uart_driver_install(UART_NUM_0, 1024, 2048, 0, NULL, 0));
    usb_serial_jtag_driver_config_t usbconf = {.tx_buffer_size=2048,.rx_buffer_size=1024};
    usb = usb_serial_jtag_is_driver_installed() || usb_serial_jtag_driver_install(&usbconf)==ESP_OK;
    if (nvs_flash_init()!=ESP_OK || nvs_open("wavesense", NVS_READWRITE, &store)!=ESP_OK) {
        for (;;) { status("NVS_ERROR"); vTaskDelay(pdMS_TO_TICKS(1000)); }
    }
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    sta = esp_netif_create_default_wifi_sta();
    configASSERT(sta);
    wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&init));
    ESP_ERROR_CHECK(esp_wifi_set_storage(WIFI_STORAGE_RAM));
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    samples = xQueueCreate(24, sizeof(sample_t));
    configASSERT(samples);
    size_t size = sizeof cred;
    if (nvs_get_blob(store, "network", &cred, &size) != ESP_OK || size!=sizeof cred)
        memset(&cred,0,sizeof cred);
    join();
    int64_t next_frame=0, next_status=0;
    for (;;) {
        feed(&serial[0], buf, uart_read_bytes(UART_NUM_0,buf,sizeof buf,0));
        if (usb) feed(&serial[1], buf, usb_serial_jtag_read_bytes(buf,sizeof buf,0));
        int64_t t=now_ms();
        if (t>=next_health) { health(t); next_health=t+500; }
        if (t>=next_frame) {
            if (active) frame(t);
            next_frame = (t/50+1)*50;
        }
        if (t>=next_status) { status(state); next_status=t+1000; }
        vTaskDelay(pdMS_TO_TICKS(5) + 1);
    }
}
void app_main(void) {
    esp_log_level_set("*", ESP_LOG_NONE);
    BaseType_t ok = xTaskCreate(run, "wavesense", 8192, NULL, 5, NULL);
    configASSERT(ok == pdPASS);
}
