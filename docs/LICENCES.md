# 依赖与许可核对

**待买方确认例外。** 本样板按发行包逐项核对，未取得全面白名单批准。只交付原创源码、锁文件与复验说明，不随包分发第三方源码树、浏览器、轮子或容器镜像。

## 浏览器与构建

|用途|组件|发行包声明|
|---|---|---|
|页面|React 19.3.1、React DOM 19.3.1、scheduler 0.28.0|MIT|
|构建|esbuild 0.28.2 与 26 个可选平台包，按平台只装一个原生包|MIT|
|仅浏览器自动化|playwright-core 1.66.1|Apache-2.0，其内联组件见下|

[逐包清单](dependencies.json)列出 package-lock.json 的全部 31 项和 Python 的 14 项，包含锁文件摘要。npm 清单中的 `direct` 和 `transitive` 指在页面中使用，`build` 与 `platform` 只用于打包，`qa` 只用于测试。构建将 React、React DOM、scheduler 随包所附的完整相同 MIT 声明放进 bundle.js 文件头，另保留构建器收集的声明。运行时仅需 dist 三个文件和 Python 服务端。

Playwright 只用本机 Chromium。开发机的 `npm ci --ignore-scripts` 和干净本机的 `sh start.sh` 默认会装此测试驱动。容器构建用 `npm ci --omit=dev --ignore-scripts` 排除它，最终服务镜像也不复制 Node、esbuild 或测试。需要纯运行环境时，可先使用相同的 omit 命令，再运行 `sh start.sh`，此时浏览器自动化需在独立测试环境运行。

- 按 playwright-core 的 `LICENSE`、`NOTICE`、`ThirdPartyNotices.txt`、`lib/*.LICENSE` 核查。两个 JS 通知文件共 83 段、去重 81 个内联包，逐一记录在 `qaInlinedNoticeFamilies`，通知文件摘要在 `qaNoticeHashes`。按文本分组，66 项为 MIT 类，5 项为 BSD 类，proxy-agent-negotiate 1.1.0 的通知只声明 MIT 而未附全文，已核对 [npm 声明](https://registry.npmjs.org/proxy-agent-negotiate/1.1.0)。
- 另有 7 项 ISC（graceful-fs、ini、isexe、signal-exit、which、yaml、zod-to-json-schema），2 项 BlueOak-1.0.0（@isaacs/nonrecursive-glob-match、minimatch）。WebP 通知载明 libwebp 使用 BSD-3-Clause，Emscripten 可选 MIT。若测试环境也受同一白名单限制，需确认这些范围，不能仅凭顶层 Apache-2.0 作整体声明。
- 本清单核查包管理器依赖及上述测试工具通知，不构成整个操作系统、解释器、浏览器、基础镜像、原生二进制内含的全部上游代码审计。镜像使用官方版本分支标签，未按摘要冻结。若合同覆盖这些工具，需单独核定。

## Python 服务

|用途|组件|发行包声明|
|---|---|---|
|直接|FastAPI 0.168.4、Uvicorn 0.58.0|分别为 MIT、BSD-3-Clause|
|传递|annotated-doc、annotated-types、anyio、h11、pydantic、pydantic-core、typing-inspection|MIT|
|传递|click、idna、starlette|BSD-3-Clause|
|传递|opentelemetry-api|Apache-2.0|
|传递|typing-extensions 4.16.0|**PSF-2.0，待确认**|

证据来自已安装发行包的 METADATA 与随附许可文件，[FastAPI 的版本元数据](https://pypi.org/pypi/fastapi/0.168.4/json)列出 `typing-extensions>=4.13.0`，Pydantic 2.14.4 及其核心也要求不低于 4.16.0。[typing-extensions 4.16.0](https://pypi.org/project/typing-extensions/4.16.0/) 以 PSF-2.0 发布。本组锁定版本和 Python 3.12 下该要求有效。不能通过删包、修改元数据或移除声明满足白名单。若不允许这项例外，可商议将本地模拟服务换成另一实现，重新进行接口与浏览器验收。替代版本尚未交付。CPython 本身的许可和上述第三方包分别判断。

requirements.txt 锁定二进制轮子，面向 Python 3.12、Linux glibc 和 macOS 的 x86_64 或 ARM64。实装只覆盖 Linux x86_64，其余原生轮子仅核对 PyPI 发布摘要。未启用遥测导出器。依赖原许可证文件随安装保留，后续如分发构建产物或镜像，需随附相应许可证及第三方声明。

## 本地复核

在隔离的 Python 3.12 虚拟环境和空白项目副本执行。npm ci 会重建该副本的 node_modules。

```sh
python -m pip install --only-binary=:all: --require-hashes -r requirements.txt
python -m pip check
npm ci --ignore-scripts --no-fund --no-audit
npm run build
npm run audit:bundle
```

最后一条核对锁摘要、声明、npm 已装包、测试工具通知、Dockerfile/Compose 静态约束及前端构建物。不会启动容器，不会授予例外或作合规认证。仅通过 Compose 端口映射限制主机入口，不代表容器已禁止出网。冷启动、健康检查、真实浏览器与重启后的会话清理须分别复验。
