---
type: static_route
description: 静态路由配置（适用于 S5700/S3700/AR）
parameters:
  route_configs: { type: string, required: true, description: "静态路由命令（预格式化），如 'ip route-static 0.0.0.0 0.0.0.0 10.0.0.1\\n ip route-static 10.23.0.0 255.255.0.0 10.0.0.2 preference 70'" }
---

{{route_configs}}
