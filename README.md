# enspMCP
MCP 服务，让AI可以操作模拟设备。

### 环境要求
本地安装 Node.js

### 部署步骤
1. 下载或者克隆本项目到本地任意文件夹
2. 打开终端进入项目目录，安装依赖
```bash
   npm install
```
3. 在任意AI 客户端的 mcp 配置文件中添加下面配置

> ⚠️ **务必把 args 里面的路径修改为你本机项目的真实路径**
```
"mcpServers": {
  "ensp": {
    "type": "stdio",
    "command": "node",
    "args": [
      "你的本地路径/ensp-mcp-server.js"
    ],
    "env": {}
  }
}
```
