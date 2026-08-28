---
type: fw_ipsec
description: USG6000V1 IPSec VPN 配置 — IKE 提议 / IPsec 提议 / 安全策略 / 策略模板（基于 V500R005C10 官方 CLI，支持 Site-to-Site 和 L2TP over IPSec）
parameters:
  config_type: { type: string, required: true, enum: ["ike-proposal", "ipsec-proposal", "policy-template", "policy", "l2tp-over-ipsec"], description: "配置类型" }
  # IKE Proposal
  ike_proposal_name: { type: string, required: false, description: "IKE: 提议名称" }
  ike_version: { type: string, required: false, default: "v1", enum: ["v1", "v2"], description: "IKE: 版本" }
  ike_dh: { type: string, required: false, default: "group2", description: "IKE: DH 组 group1/group2/group5/group14" }
  ike_encryption: { type: string, required: false, default: "aes-128", description: "IKE: 加密算法 aes-128/aes-192/aes-256/3des/des" }
  ike_auth: { type: string, required: false, default: "sha1", description: "IKE: 认证算法 sha1/sha2-256/md5" }
  ike_lifetime: { type: number, required: false, default: 86400, description: "IKE: SA 生存期（秒）" }
  # IKE Peer
  ike_peer_name: { type: string, required: false, description: "IKE: 对等体名称" }
  ike_peer_address: { type: string, required: false, description: "IKE: 对端 IP 地址" }
  ike_peer_pre_shared_key: { type: string, required: false, description: "IKE: 预共享密钥" }
  ike_peer_id_type: { type: string, required: false, default: "ip", description: "IKE: 对端 ID 类型 ip/fqdn/user-fqdn" }
  ike_peer_id_value: { type: string, required: false, description: "IKE: 对端 ID 值" }
  ike_local_id_type: { type: string, required: false, description: "IKE: 本端 ID 类型" }
  ike_local_id_value: { type: string, required: false, description: "IKE: 本端 ID 值" }
  # IPsec Proposal
  ipsec_proposal_name: { type: string, required: false, description: "IPsec: 提议名称" }
  ipsec_esp_encryption: { type: string, required: false, default: "esp authentication-algorithm sha1", description: "IPsec: ESP 认证算法命令片段，如 'esp authentication-algorithm sha1'" }
  ipsec_esp_encryption_add: { type: string, required: false, description: "IPsec: ESP 加密算法命令片段，如 'esp encryption-algorithm aes-128'" }
  ipsec_ah_auth: { type: string, required: false, description: "IPsec: AH 认证算法命令片段，如 'ah authentication-algorithm sha2-256'" }
  # Policy Template
  template_name: { type: string, required: false, description: "Policy Template: 模板名称" }
  template_proposal: { type: string, required: false, description: "Policy Template: 引用的 IPsec 提议" }
  template_pfs: { type: string, required: false, description: "Policy Template: PFS dh-group，如 dh-group2" }
  # Policy
  policy_name: { type: string, required: false, description: "IPsec Policy: 策略名称（模板方式）" }
  policy_seq: { type: number, required: false, default: 10, description: "IPsec Policy: 序列号" }
  policy_tunnel_local: { type: string, required: false, description: "IPsec Policy: 本端隧道接口 IP" }
  policy_tunnel_remote: { type: string, required: false, description: "IPsec Policy: 对端隧道接口 IP" }
  policy_apply_interface: { type: string, required: false, description: "IPsec Policy: 应用出接口" }
  # L2TP over IPSec
  l2tp_name: { type: string, required: false, description: "L2TP: 名称" }
  l2tp_server_ip: { type: string, required: false, description: "L2TP: 服务器 IP" }
  l2tp_client_network: { type: string, required: false, description: "L2TP: 客户端虚拟网段，如 192.168.200.0" }
  l2tp_client_mask: { type: string, required: false, description: "L2TP: 子网掩码，如 255.255.255.0" }
  l2tp_pool: { type: string, required: false, description: "L2TP: 地址池名" }
  l2tp_pool_range: { type: string, required: false, description: "L2TP: 地址池范围，如 '192.168.200.1 192.168.200.254'" }
  l2tp_user: { type: string, required: false, description: "L2TP: 用户名" }
  l2tp_password: { type: string, required: false, description: "L2TP: 密码" }
  l2tp_auth_mode: { type: string, required: false, default: "chap", description: "L2TP: 认证方式 pap/chap" }
---
{{#eq config_type "ike-proposal"}}
ike proposal {{ike_proposal_name}}
 encryption-algorithm {{ike_encryption}}
 authentication-algorithm {{ike_auth}}
 dh {{ike_dh}}
 authentication-method pre-share
 integrity-algorithm hmac-sha1-96
 sa duration {{ike_lifetime}}
 quit
{{/eq}}

{{#eq config_type "ipsec-proposal"}}
ipsec proposal {{ipsec_proposal_name}}
{{#if ipsec_esp_encryption_add}}{{ipsec_esp_encryption_add}}{{/if}}
{{#if ipsec_esp_encryption}}{{ipsec_esp_encryption}}{{/if}}
{{#if ipsec_ah_auth}}{{ipsec_ah_auth}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "policy-template"}}
ipsec policy-template {{template_name}} {{policy_seq}}
 ike-peer {{ike_peer_name}}
 proposal {{template_proposal}}
{{#if template_pfs}} pfs {{template_pfs}}{{/if}}
 quit
{{/eq}}

{{#eq config_type "policy"}}
ipsec policy {{policy_name}} {{policy_seq}} isakmp
 ike-peer {{ike_peer_name}}
 proposal {{ipsec_proposal_name}}
{{#if policy_tunnel_local}} tunnel local {{policy_tunnel_local}}{{/if}}
{{#if policy_tunnel_remote}} tunnel remote {{policy_tunnel_remote}}{{/if}}
 quit

interface {{policy_apply_interface}}
 ipsec policy {{policy_name}}
 quit
{{/eq}}

{{#eq config_type "l2tp-over-ipsec"}}
# L2TP 地址池
ip pool {{l2tp_pool}}
 gateway-list {{l2tp_client_network}} {{l2tp_client_mask}}
 network {{l2tp_client_network}} mask {{l2tp_client_mask}}
 quit

# L2TP 用户
aaa
 local-user {{l2tp_user}} password cipher {{l2tp_password}}
 local-user {{l2tp_user}} service-type ppp
 quit

# L2TP 组
l2tp-group 1
 allow l2tp virtual-template 0
 tunnel name L2TP-VPN
 quit

# Virtual-Template
interface Virtual-Template 0
 ppp authentication-mode {{l2tp_auth_mode}}
 remote address pool {{l2tp_pool}}
 ip address {{l2tp_client_network}} {{l2tp_client_mask}}
 quit

# IPSec 保护 L2TP
ipsec proposal l2tp_proposal
 esp authentication-algorithm sha1
 esp encryption-algorithm aes-128
 quit

ike proposal l2tp_ike
 encryption-algorithm aes-128
 authentication-algorithm sha1
 dh group2
 quit

ike peer l2tp_peer
 ike-proposal l2tp_ike
 pre-shared-key cipher {{ike_peer_pre_shared_key}}
 version 2
 quit

ipsec policy l2tp_policy 10 isakmp
 ike-peer l2tp_peer
 proposal l2tp_proposal
 quit

interface {{policy_apply_interface}}
 ipsec policy l2tp_policy
 quit
{{/eq}}
