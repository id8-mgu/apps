#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Our changes to UxPlay (at UXPLAY_REV). Each edit must find its text exactly once, or the build stops.

From myAirPlay (github.com/aurelmarius/bmw-apps, native/uxplay-mgu/patch.py, GPL-3.0-or-later):
  global.h, raop.c   the receiver calls itself AppleTV5,4 / 366.0: iOS 27 mirrors during CarPlay only to such a one
  mdnsd.c            the address to announce comes from UXPLAY_MDNS_IPV4, and IPv6 is left out
  raop.c             an end of a video that never began is ignored, not an assert
Ours, the lock (UxPlay's own code entry can be walked round, see README.md):
  raop.c             a phone that has not proved that it is known may only ask for information and pair
  raop_handlers.h    a phone is known by its key, checked at each connection, also after the open /pair-setup;
                     a code is good for one try and only after it was shown; six codes at most, then none until a restart
  uxplay.cpp         the code and a newly paired phone go to the service, on stdout

    python3 patch.py <uxplay source folder>
"""
import os, sys
src = sys.argv[1]


def edit(rel, pairs):
    p = os.path.join(src, rel)
    s = open(p, encoding='utf-8').read()
    for a, b in pairs:
        if s.count(a) != 1:
            sys.exit('%s: expected 1 match, found %d: %r' % (rel, s.count(a), a[:70]))
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8').write(s)
    print('patched ' + rel)


edit('lib/global.h', [
    ('#define GLOBAL_MODEL    "AppleTV3,2"', '#define GLOBAL_MODEL    "AppleTV5,4"   /* mgu */'),
    ('#define GLOBAL_VERSION  "220.68"', '#define GLOBAL_VERSION  "366.0"        /* mgu */'),
])
edit('lib/mdnsd/mdnsd.c', [
    ('    int fd;\n    struct sockaddr_in remote;\n',
     '    int fd;\n    struct sockaddr_in remote;\n'
     '    const char *forced = getenv("UXPLAY_MDNS_IPV4");   /* mgu: the network to announce on */\n'
     '    if (forced && inet_pton(AF_INET, forced, &addr) == 1) {\n        return addr;\n    }\n'),
    ('    mdnsd->sock_fd6 = mdns_open_socket6(mdnsd->ipv6_scope_id);', '    mdnsd->sock_fd6 = -1;   /* mgu: IPv4 only */'),
])
edit('lib/raop.c', [
    ('    int id = raop->current_video;\n    assert (id >= 0);\n', '    int id = raop->current_video;\n    if (id < 0) return;   /* mgu */\n'),
    ('    bool use_pin;\n', '    bool use_pin;\n    int mgu_codes;        /* mgu: codes shown since the last phone that got in */\n'),
    ('    bool authenticated;\n    bool have_active_remote;\n',
     '    bool authenticated;\n    bool have_active_remote;\n    bool mgu_claims;      /* mgu: this connection named the key of a known phone */\n'
     '    bool mgu_known;       /* mgu: ... and proved that it holds that key */\n'),
    ('    if (handler != NULL) {\n        handler(conn, request, *response, &response_data, &response_datalen);\n',
     '    /* mgu: until the phone has proved that it is a known one, nothing but asking what we are and pairing */\n'
     '    if (raop->use_pin && !conn->mgu_known && handler != NULL && handler != &raop_handler_info && handler != &raop_handler_options &&\n'
     '        handler != &raop_handler_pairpinstart && handler != &raop_handler_pairsetup_pin && handler != &raop_handler_pairsetup &&\n'
     '        handler != &raop_handler_pairverify && handler != &raop_handler_fpsetup) {\n'
     '        logger_log(raop->logger, LOGGER_ERR, "mgu: refused %s %.40s: not a known phone", method, url);\n'
     '        http_response_init(*response, protocol, 470, "Connection Authorization Required");\n'
     '        handler = NULL;\n'
     '    } else\n'
     '    if (handler != NULL) {\n        handler(conn, request, *response, &response_data, &response_datalen);\n'),
])
edit('lib/raop_handlers.h', [
    # a code: shown at most six times, never one that was not shown
    ('    logger_log(raop->logger, LOGGER_INFO, "client sent PAIR-PIN-START request");\n    int pin_4 = 0;\n',
     '    logger_log(raop->logger, LOGGER_INFO, "client sent PAIR-PIN-START request");\n    int pin_4 = 0;\n'
     '    if (raop->mgu_codes >= 6) {   /* mgu */\n'
     '        raop->pin = 0;\n'
     '        if (raop->mgu_codes++ == 6) logger_log(raop->logger, LOGGER_ERR, "mgu: too many codes");\n'
     '        http_response_init(response, "RTSP/1.0", 470, "Client Authentication Failure");\n'
     '        return;\n    }\n    raop->mgu_codes++;\n'),
    ('    logger_log(raop->logger, LOGGER_INFO, "*** CLIENT MUST NOW ENTER PIN = \\"%s\\" AS AIRPLAY PASSWORD", pin);\n', ''),
    ('        /* this is the initial pair-setup-pin request */\n',
     '        /* this is the initial pair-setup-pin request */\n'
     '        if (raop->use_pin && !raop->pin) {   /* mgu: UxPlay takes 0000 when no code was shown */\n'
     '            logger_log(raop->logger, LOGGER_ERR, "mgu: pairing without a code: refused");\n'
     '            plist_free(req_root_node);\n            goto authentication_failed;\n        }\n'),
    # the right code: the phone is known from here, also if it opens a new connection to go on
    ('        pairing_session_set_setup_status(conn->session);\n        plist_t res_root_node = plist_new_dict();\n        plist_t res_epk_node',
     '        pairing_session_set_setup_status(conn->session);\n'
     '        raop->mgu_codes = 0;   /* mgu */\n'
     '        {\n            char *who = NULL, *key = NULL;\n            get_pairing_session_client_data(conn->session, &who, &key);\n'
     '            if (key && raop->callbacks.register_client) raop->callbacks.register_client(raop->callbacks.cls, who, key, "");\n'
     '            free(key);\n        }\n'
     '        plist_t res_root_node = plist_new_dict();\n        plist_t res_epk_node'),
    # each connection: is it a known key, whatever was asked before
    ('    if (pairing_session_check_handshake_status(conn->session)) {\n        if (raop->use_pin) {\n            pairing_session_set_setup_status(conn->session);\n            register_check = true;\n        } else {\n            return;\n        }\n    }\n',
     '    if (raop->use_pin) register_check = true;   /* mgu: always */\n'
     '    if (pairing_session_check_handshake_status(conn->session)) {\n        if (raop->use_pin) {\n            pairing_session_set_setup_status(conn->session);\n        } else {\n            return;\n        }\n    }\n'),
    ('        if (register_check) {\n            bool registered_client = true;\n',
     '        conn->mgu_known = conn->mgu_claims = false;   /* mgu */\n'
     '        if (register_check) {\n            bool registered_client = false;\n'),
    ('            if (!registered_client) {\n                return;\n            }\n',
     '            if (!registered_client) {\n'
     '                http_response_init(response, "RTSP/1.0", 470, "Connection Authorization Required");   /* mgu */\n'
     '                return;\n            }\n            conn->mgu_claims = true;\n'),
    ('        logger_log(raop->logger, LOGGER_DEBUG, "pair-verify: signature is verified");\t    \n',
     '        logger_log(raop->logger, LOGGER_DEBUG, "pair-verify: signature is verified");\n        conn->mgu_known = conn->mgu_claims;   /* mgu */\n'),
])
edit('uxplay.cpp', [
    ('extern "C" void display_pin(void *cls, char *pin) {\n', 'extern "C" void mgu_say(const char *ev, const char *a, const char *b, const char *c);   /* mgu: mgu_renderer.c */\n'
     'extern "C" void display_pin(void *cls, char *pin) {\n    mgu_say("code", pin, "", "");\n    return;\n'),
    ('    LOGI("registered new client: %s DeviceID = %s PK = \\n%s", client_name, device_id, client_pk);\n    registered_keys.push_back(client_pk);\n    if (strlen(pairing_register.c_str())) {\n',
     '    mgu_say("paired", client_pk, device_id, client_name);   /* mgu: the service keeps the list */\n'
     '    registered_keys.push_back(client_pk);\n    if (0) {\n'),
])
