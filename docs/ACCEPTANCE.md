# 八项验收复演

运行环境为 Debian GNU/Linux 13 x86_64、Python 3.12.16、pip 26.3、Node.js 24.24.0、npm 11.21.3、Chromium 158.0.8127.0 headless，中文字体 Noto Sans CJK SC。无既有虚拟环境、node_modules 或 dist 的新副本从 sh verify.sh 开始。归档的 [verify.log](../evidence/verify.log) 是该命令的控制台记录。2026-12-24 14:24:42 至 14:25:34 UTC，包含安装和等待。复跑时随机会话标识和执行时间必然不同。

|核验点|入口及判据|本地观察与证据|
|---|---|---|
|1. 可运行源码|依 README 从干净目录启动。/api/v1/health 返回 200，实时 schema 等于归档 [OpenAPI](openapi.json)|两次通过。8 路径、11 操作。依赖及静态检查见 [audit.log](../evidence/audit.log)。没有做公开仓库匿名检查。|
|2. H5 与模拟服务|sh start.sh 启动，按 README 从渠道走到预约结果，核验名额、时段、改约、取消再约|六个设备与字号组合均通过。重复请求、满额、非法时段和旧预约保护另见 [接口测试 04](../server/test_contract.py)。[预约截图](../evidence/screens/414-150-result.png)。容器另待实跑。|
|3. 同意门槛|拒绝到咨询，页面不请求 API。勾选后提交真实当前时间、布尔值和 h5-v1。核对下载副本一致|三渠道均通过。错误类型、旧版、时间越界、未授权访问覆盖 [接口 01–02](../evidence/api.log)。[拒绝画面](../evidence/screens/390-150-refuse.png)。|
|4. AI 身份与人工出口|检查固定栏文字、可视边界、点击命中；进入前咨询，填至 3/7 转人工后继续|68 次页面状态检查通过，涵盖主要页面与异常分支。恢复中短暂状态复用同一栏，未逐帧测量。人工、热线与权限对话均为模拟。|
|5. 查看、更正、下载、撤回|修改称呼后下载，核对 7 项及授权记录。带有效预约撤回，旧 token 再取返回 401|六条旅程均通过。新浏览器上下文下 sessionStorage、localStorage、Cookie、Cache Storage 和 IndexedDB 均无留存。另测未成年停止。[资料页](../evidence/screens/390-150-profile.png)。未检查设备文件系统、真实跨系统清除或备份。|
|6. 窄屏与大字|375×812、390×844、414×896，应用字号 100% 和 150%，根字号实测 16 和 24 CSS px。检查主容器与页面宽度、控件边界和可访问名称|[32 张 Chromium 截图](../evidence/screens/)，各组最大横向溢出 0 px。[375](../evidence/screens/375-150-intro.png) · [390](../evidence/screens/390-150-policy.png) · [414](../evidence/screens/414-150-chat.png)。键盘空格切换同意，语音失败回到文字焦点。未测试系统字体缩放、实体手机、软键盘和读屏设备。|
|7. 断网 10 秒|390 宽大字，填写 3 项后切换浏览器离线，确认健康请求失败且按钮锁定，恢复时等 /me 成功后检查会话及进度，再刷新|[离线](../evidence/screens/390-150-offline.png) 10,133 ms，[重连](../evidence/screens/390-150-reconnected.png) 后同一会话 3/7，没有再次建档，刷新后继续至预约。只验证已确认状态，未覆盖提交瞬间丢包。|
|8. 一条命令 E2E|sh verify.sh；任何阶段失败返回非零，测试在回环运行|[接口](../evidence/api.log) 9/9，[浏览器](../evidence/e2e.json) 6/6，页面外部请求 0、脚本异常 0。重启后旧会话 401、健康 200。冷首屏 3/3。|

## 首屏性能与测试边界

[原始指标](../evidence/speed.json)由 [tests/speed.mjs](../tests/speed.mjs) 生成。每次新浏览器上下文，禁用缓存和 Service Worker，390×844、DPR 2。使用 Chromium DevTools 的 4G 参数模拟，延迟 150 ms，下行 1.6 Mbps，上行 750 kbps，CPU 不限速。仅访问本机回环源。以首次内容绘制、观察窗口内最大内容绘制和标题、勾选框、禁用开始键连续两帧可见的最晚时间计。加载后至少再观察 1 秒。

三次分别为 782.21、779.21、784.41 ms。中位 782.21 ms，最慢 784.41 ms，均在 2,000 ms 内。每次 3 个响应，传输量 84,410 字节。不能据此承诺运营商、DNS、TLS、真机或生产服务性能。

## 复查路线

- tests/e2e.mjs 真实点击页面、下载并解析副本。检查不在列表的输入未上送，模拟语音拒绝、失败、成功待确认，站点选择与预约事件次数。脚本只输出汇总，不留会话或请求体。
- server/test_contract.py 在独立随机端口启动 HTTP 服务。到期按受控时间边界测试，未等满 30 分钟。事件验签和还原权限使用进程内模拟权限。无真实外部端点。
- 在已经启动且测试依赖完备时可执行 node tests/e2e.mjs 和 node tests/speed.mjs。重新全量复验前停掉手动服务。附带日志 api.log、audit.log 分别是同一新副本在一键命令后另跑 .venv/bin/python -B -m unittest -v server.test_contract 以及 npm run audit:bundle 的输出。
- 许可与容器是独立条件。静态通过表示文件匹配已记录的约束，PSF-2.0 例外未核准。详见 [许可核对](LICENCES.md)。没有运行外部 CI、部署、真实语音识别、地图、电话、跨任务业务引擎或生产适配器。
