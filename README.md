# 风屿 · 骑手到站预约 H5

**本机演示，全部资料虚构。** 可在手机宽度下从渠道入口走到预约、改约和删除。React H5 与 FastAPI 模拟服务同源运行。仅用页面提供的选项，请勿输入、上传或接入真实资料。所有工作安排和录用均由人工负责，程序不做意向、资格判断、打分或淘汰。

[入口截图](evidence/screens/390-100-intro.png) · [大字问答](evidence/screens/375-150-policy.png) · [预约结果](evidence/screens/414-150-result.png) · [八项核验](docs/ACCEPTANCE.md) · [OpenAPI](docs/openapi.json) · [许可边界](docs/LICENCES.md)

## 本地启动

在空目录解压后，进入含本文件的目录。需要 Python 3.12（含 venv 和 pip）、Node.js 24、自带 npm 11 的环境、中文字体和空闲的 127.0.0.1:8207。建议 Linux x86_64。首次安装需要从 PyPI 和 npm 官方源读取锁定依赖。不要在已有业务环境中运行。未激活虚拟环境时脚本使用 python3.12 创建本目录的 .venv，已激活时仅使用专为本样板准备的空虚拟环境。运行期间无需模型、定位、话费、麦克风或账户密钥。

```sh
sh start.sh
```

打开 [海报入口](http://127.0.0.1:8207/?source_channel=poster)，或将 source_channel 换成 campus、link。缺失或无法识别时前端回退至 link，直接向接口提交非法渠道会被拒绝。等页面显示后按下面步骤检查。Ctrl+C 停止服务。

1. **拒绝路径**。先不勾选，检查开始键禁用。选择不同意，试用模拟咨询，返回首页。此段没有创建服务端会话。
2. **登记与帮助**。勾选后开始，按每题第一个快捷选项填写。第 3 项后可以断网 10 秒，恢复后继续。语音按钮可模拟成功、拒绝和失败，成功也要自己确认发送。点上方人工入口，不丢已填进度。任一题都能点“到站带什么？”查看来源和提示。
3. **预约与更改**。完成 7 项后选择站点和时段，检查站点、虚构距离、名额、到站须知和预约结果。改到另一站后可以取消。时段是建会话次日的北京时间，无真实库存。导航、电话和转人工只显示本地模拟结果。
4. **资料权利**。点右上角人物图标，查看授权版本和时间，更正称呼，下载本地 JSON，再撤回并确认删除。刷新不能继续旧会话。设备上的下载副本需自行删除。对话内仅可发快捷选项或规定短语，“我未成年”会结束并清除演示会话。

## 一条命令复验

先停掉手动服务。在执行机安装可正常启动的本地 Chromium 和中文字体。如浏览器不在 /usr/bin/chromium，先将 CHROMIUM_PATH 设为真实可执行路径。测试不会下载浏览器。运行下列命令，它会自行启动并关闭两次服务。

```sh
sh verify.sh
```

脚本运行依赖和构建检查、OpenAPI 对照、9 组回环 HTTP 测试、6 条 Chromium 旅程、3 次受控首屏测量，再重启验证会话失效。成功退出 0，任一步失败都返回非零。新证据写入 runs/e2e.json、runs/speed.json 和 runs/screens/，可用 KITE_EVIDENCE 指向另一个空目录。不会覆盖 evidence/ 下的留存结果。如看到启动失败，可单独运行 sh start.sh 检查软件版本、端口、安装网络与构建输出。仅验证哈希可在 Linux 使用 sha256sum -c SHA256SUMS。

**容器入口，仅做了静态检查**。需已安装 Docker Engine 和 Compose v2。先释放 8207，使用独立项目名，构建时需要访问公共镜像和包源。

```sh
docker compose -p kiteh5demo config --quiet
docker compose -p kiteh5demo up --build --wait
curl -fsS http://127.0.0.1:8207/api/v1/health
```

页面入口相同。若主机备有测试依赖与浏览器，可在另一终端运行 node tests/e2e.mjs 和 node tests/speed.mjs；不要同时运行会启动本地服务的 verify.sh。手动复查可先同意并填一项，执行 docker compose -p kiteh5demo restart，待健康恢复后刷新，应要求重新同意。结束用 docker compose -p kiteh5demo down。服务仅向宿主回环映射端口。没有卷，模拟会话随进程结束清空。端口限制不等同出站隔离。

## 接口与交接

- 页面和样式在 web/，原创图标及骑手插图在 web/art.jsx。scripts/build.mjs 打包 React 并保留许可。scripts/audit.mjs 核对依赖、静态容器约束和打包产物。锁文件为 package-lock.json、requirements.txt，逐包审查在 docs/dependencies.json。
- server/main.py 提供 [同源在线契约](http://127.0.0.1:8207/api/v1/openapi.json)。REST 前缀 /api/v1。POST /agent/sessions 接受 source_channel、consent、consent_version、consent_at，返回 session_id 及响应头 X-Session-Token。后续认证请求携带同名头。JSON 错误字段为 code、message。拒绝非布尔同意、旧版本、偏差大于 5 分钟或无时区的时间。会话按服务端创建时刻计 30 分钟。到期请求会清理，后台 5 秒清理一次。
- 对话桩通过 POST /agent/sessions/{id}/messages 接收白名单示例。GET /me 获取状态，PATCH /me 更正，GET /me/export 下载，DELETE /me 撤回。候选资料的七项是 name_token、birth_ym、area_text、job_type、has_ebike、start_text、experience_text。只对虚构称呼使用内存代号，phone_token 为空，health_cert 为 unknown。状态枚举为对接预留，本样板不会执行录取、拒绝或面试结果决策。
- 预约桩在完成 7 项后返回站点、经纬度占位、名额、距离、时段。POST /bookings 用 station_id 与 slot_start 预约或改约，先验证再替换。同一有效时段重复操作保留原预约。DELETE /bookings 取消。名额是每个会话的合成快照，无跨用户库存竞争、真实调度或外部通知。
- 本地事件仅含 id、type、candidate_id、at。candidate.created、candidate.updated、candidate.completed、booking.created、booking.cancelled、handoff.requested 在同一进程内签名校验并按事件 ID 去重。未发送给平台或第三方。/vault/tokenize 与 /vault/detokenize 只对合成夹具生效，普通会话无还原权限。此处没有生产密钥库、真实身份系统、持久化数据库或消息引擎。
- 浏览器只把短期会话标识和令牌写入本标签页的 sessionStorage。拒绝后不建立会话，撤回时清除应用状态和该项存储。刷新会重新读取已确认进度。下载副本不包含登录令牌或可还原称呼的代号。更正改变当前资料，历史对话可保留原合成选项，撤回删除整段。未同步输入、进程重启、已过期和已撤回会话不承诺恢复。

本包系 AI 辅助独立编写的合成演示。未使用外部客户素材或生产系统。正式对接前需确认渠道表、授权文案和期限、字段枚举、版本化政策、预约与事件契约、转人工渠道、可用的语音和地图方案、真机环境及许可范围。许可例外见 docs/LICENCES.md。未签署或代为授予额外使用权。
