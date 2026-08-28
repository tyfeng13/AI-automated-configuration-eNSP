---
type: fw_profile
description: USG6000V1 安全配置文件 — AV 防病毒 / IPS 入侵防御 / URL 过滤 / 文件过滤 / 内容过滤（基于 V500R005C10 官方 CLI，需对应 License）
parameters:
  profile_type: { type: string, required: true, enum: ["av", "ips", "url", "file-block", "content"], description: "配置文件类型" }
  profile_name: { type: string, required: true, description: "配置文件名称" }
  av_protocols: { type: string, required: false, description: "AV: 扫描协议（预格式化），如 'protocol http\\n protocol ftp\\n protocol smtp'" }
  av_exempt: { type: string, required: false, description: "AV: 例外（预格式化），如 'exempt-file virus-name Win32.Test*\n exempt-file file-ext zip'" }
  ips_signature_id: { type: string, required: false, description: "IPS: 签名过滤器（预格式化），如 'signature-set severity high\n signature-set protocol icmp'" }
  ips_protocols: { type: string, required: false, description: "IPS: 应用协议（预格式化），如 'protocol http\n protocol ftp'" }
  url_category: { type: string, required: false, description: "URL: 分类（预格式化），如 'category Adult\n category Gambling'" }
  url_action: { type: string, required: false, default: "block", description: "URL: 动作 block/alert/allow" }
  block_file_types: { type: string, required: false, description: "File-block: 阻断文件类型（预格式化），如 'block file-type exe\n block file-type zip\n block file-type rar'" }
  content_type: { type: string, required: false, description: "Content: 内容过滤类型（预格式化），如 'text-filter\n file-filter'" }
  content_keyword: { type: string, required: false, description: "Content: 关键词（预格式化），如 'keyword qiye key' 要求拼接'\\n'换行" }
---
{{#eq profile_type "av"}}
profile type anti-virus name {{profile_name}}
{{#if av_protocols}}{{av_protocols}}{{/if}}
{{#if av_exempt}}{{av_exempt}}{{/if}}
 quit
{{/eq}}

{{#eq profile_type "ips"}}
profile type ips name {{profile_name}}
{{#if ips_signature_id}}{{ips_signature_id}}{{/if}}
{{#if ips_protocols}}{{ips_protocols}}{{/if}}
 quit
{{/eq}}

{{#eq profile_type "url"}}
profile type url-filter name {{profile_name}}
{{#if url_category}}{{url_category}}{{/if}}
 default-action {{url_action}}
 quit
{{/eq}}

{{#eq profile_type "file-block"}}
profile type file-block name {{profile_name}}
{{#if block_file_types}}{{block_file_types}}{{/if}}
 quit
{{/eq}}

{{#eq profile_type "content"}}
profile type content-filter name {{profile_name}}
{{#if content_type}}{{content_type}}{{/if}}
{{#if content_keyword}}{{content_keyword}}{{/if}}
 quit
{{/eq}}
