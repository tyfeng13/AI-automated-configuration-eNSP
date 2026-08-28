---
type: ar_vpn
description: AR2220 VPN 隧道配置 — GRE / IPSec Site-to-Site / L2TP（基于 V200R003C00 官方 CLI）
parameters:
  config_type: { type: string, required: true, enum: ["gre", "ipsec", "l2tp-lac", "l2tp-lns"], description: "配置类型" }
  # GRE
  tunnel_id: { type: number, required: false, description: "GRE: Tunnel 接口编号" }
  tunnel_ip: { type: string, required: false, description: "GRE: Tunnel 接口 IP 掩码，如 10.0.0.1 255.255.255.252" }
  gre_source: { type: string, required: false, description: "GRE: 源 IP" }
  gre_destination: { type: string, required: false, description: "GRE: 目标 IP" }
  gre_ttl: { type: number, required: false, default: 255, description: "GRE: TTL" }
  # IPSec common
  ipsec_acl: { type: number, required: false, description: "IPSec: 触发 ACL 编号" }
  psk: { type: string, required: false, description: "IPSec/L2TP: 预共享密钥" }
  remote_ip: { type: string, required: false, description: "IPSec/L2TP: 对端 IP" }
  local_ip: { type: string, required: false, description: "IPSec: 本端 IP" }
  local_interface: { type: string, required: false, description: "IPSec: 本端接口" }
  # IKE
  ike_proposal_name: { type: string, required: false, default: "default", description: "IKE 提议名" }
  ike_encryption: { type: string, required: false, default: "aes-128", enum: ["aes-128", "aes-192", "aes-256", "3des", "des"], description: "IKE 加密算法" }
  ike_authentication: { type: string, required: false, default: "sha1", enum: ["sha1", "sha2-256", "md5"], description: "IKE 认证算法" }
  ike_dh: { type: string, required: false, default: "group2", enum: ["group1", "group2", "group5", "group14"], description: "IKE DH 组" }
  ike_sa_duration: { type: number, required: false, default: 86400, description: "IKE SA 生存期（秒）" }
  # IPSec
  ipsec_proposal_name: { type: string, required: false, default: "default", description: "IPSec 提议名" }
  esp_encryption: { type: string, required: false, default: "aes-128", enum: ["aes-128", "aes-192", "aes-256", "3des", "des", "null"], description: "ESP 加密算法" }
  esp_authentication: { type: string, required: false, default: "sha1", enum: ["sha1", "sha2-256", "md5"], description: "ESP 认证算法" }
  ipsec_sa_duration: { type: number, required: false, default: 3600, description: "IPSec SA 生存期（秒）" }
  ipsec_policy_name: { type: string, required: false, default: "policy1", description: "IPSec 策略名" }
  ipsec_seq: { type: number, required: false, default: 10, description: "IPSec 策略序列号" }
  # L2TP
  l2tp_group_id: { type: number, required: false, default: 1, description: "L2TP 组号" }
  l2tp_tunnel_name: { type: string, required: false, description: "L2TP 隧道名" }
  l2tp_user: { type: string, required: false, description: "L2TP: 用户名" }
  l2tp_password: { type: string, required: false, description: "L2TP: 密码" }
  l2tp_vt_id: { type: number, required: false, default: 0, description: "L2TP: Virtual-Template 编号" }
  l2tp_vt_ip: { type: string, required: false, description: "L2TP-LNS: Virtual-Template IP 掩码" }
  l2tp_pool_name: { type: string, required: false, default: "l2tp_pool", description: "L2TP-LNS: 地址池名" }
  l2tp_pool_network: { type: string, required: false, description: "L2TP-LNS: 地址池网段，如 192.168.200.0" }
  l2tp_pool_mask: { type: string, required: false, description: "L2TP-LNS: 地址池掩码" }
  l2tp_gateway: { type: string, required: false, description: "L2TP-LNS: 地址池网关" }
  l2tp_auth_mode: { type: string, required: false, default: "chap", enum: ["pap", "chap"], description: "L2TP: PPP 认证方式" }
---
{{#eq config_type "gre"}}
interface Tunnel {{tunnel_id}}
 ip address {{tunnel_ip}}
 tunnel-protocol gre
 source {{gre_source}}
 destination {{gre_destination}}
 ttl {{gre_ttl}}
 quit
{{/eq}}

{{#eq config_type "ipsec"}}
# IKE Proposal
ike proposal {{ike_proposal_name}}
 encryption-algorithm {{ike_encryption}}
 authentication-algorithm {{ike_authentication}}
 dh {{ike_dh}}
 sa duration {{ike_sa_duration}}
 quit

# IPSec Proposal
ipsec proposal {{ipsec_proposal_name}}
 esp authentication-algorithm {{esp_authentication}}
 esp encryption-algorithm {{esp_encryption}}
 sa duration {{ipsec_sa_duration}}
 quit

# IKE Peer
ike peer {{ipsec_policy_name}}
 pre-shared-key {{psk}}
 ike-proposal {{ike_proposal_name}}
{{#if remote_ip}} remote-address {{remote_ip}}{{/if}}
{{#if local_ip}} local-address {{local_ip}}{{/if}}
 quit

# IPSec Policy
ipsec policy {{ipsec_policy_name}} {{ipsec_seq}} isakmp
 security acl {{ipsec_acl}}
 ike-peer {{ipsec_policy_name}}
 proposal {{ipsec_proposal_name}}
 quit

# Apply on interface
{{#if local_interface}}
interface {{local_interface}}
 ipsec policy {{ipsec_policy_name}}
 quit
{{/if}}
{{/eq}}

{{#eq config_type "l2tp-lac"}}
# LAC side: initiates tunnel to LNS
l2tp-group {{l2tp_group_id}}
 tunnel name {{l2tp_tunnel_name}}
 start l2tp {{remote_ip}} fullusername {{l2tp_user}}
 tunnel authentication
 tunnel password cipher {{l2tp_password}}
 quit

# Dialer interface for L2TP
interface Virtual-Template {{l2tp_vt_id}}
 ppp chap user {{l2tp_user}}
 ppp chap password cipher {{l2tp_password}}
 ip address ppp-negotiate
 quit
{{/eq}}

{{#eq config_type "l2tp-lns"}}
# LNS side: receives L2TP tunnels from LAC
ip pool {{l2tp_pool_name}}
 network {{l2tp_pool_network}} mask {{l2tp_pool_mask}}
 gateway-list {{l2tp_gateway}}
 quit

aaa
 local-user {{l2tp_user}} password cipher {{l2tp_password}}
 local-user {{l2tp_user}} service-type ppp
 quit

interface Virtual-Template {{l2tp_vt_id}}
 ip address {{l2tp_vt_ip}}
 ppp authentication-mode {{l2tp_auth_mode}}
 remote address pool {{l2tp_pool_name}}
 quit

l2tp-group {{l2tp_group_id}}
 allow l2tp virtual-template {{l2tp_vt_id}}
 tunnel authentication
 tunnel password cipher {{l2tp_password}}
 quit
{{/eq}}
