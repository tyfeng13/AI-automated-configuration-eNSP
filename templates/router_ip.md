---
type: router_ip
description: 路由器/三层交换机接口 IP 地址配置（基于 VRP 官方 CLI）
parameters:
  interface: { type: string, required: true, description: "接口名，如 GigabitEthernet0/0/1" }
  ip: { type: string, required: true, description: "IP 地址和掩码，如 192.168.1.1 255.255.255.0" }
  description: { type: string, required: false, description: "接口描述，如 To_Core_Switch" }
---

interface {{interface}}
 undo shutdown
{{#if description}} description {{description}}{{/if}}
 ip address {{ip}}
 quit
