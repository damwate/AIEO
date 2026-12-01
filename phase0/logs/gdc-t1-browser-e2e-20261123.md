# GDC-RCA-01 T1 生产浏览器 E2E（2026-11-23）

## 环境
- URL：`http://192.168.0.220:8870`（生产 8870，镜像 `66ead431…`，已确认双绑定恢复）
- 登录：Padb Demo（仓库 README 记录 demo 账号），登录态由用户完成
- 数据：用 API 建临时项目 `rca01-t1-verify-1795424199945` + 方案 `fe8267c1…` + scene-b9 fixture revision（201）；测完已 DELETE 归档（200）
- 证据：`phase0/logs/gdc-e2e-s1-texture-pending.png`、`gdc-e2e-s2-warm-blocked.png`

## 结果

### 场景 1（冷启动：贴图晚于 GLB）→ PASS
- 手段：`page.route('**/assets/planting/*.ktx2')` 延迟 8s 后打开 3D，立即点「AI 照片 → 清晨照」
- 结果：页面显示「3D 画面尚未准备好，请重新拍摄」，无 AI job 卡片产生；符合 fail-closed

### 场景 2（热启动/cache 命中应放行）→ **FAIL（真 bug）**
- 手段：卸载 route，等待全部贴图请求 200（含 5 张 ktx2 + GLB），刷新页面后重试拍照
- 结果：**仍显示「3D 画面尚未准备好，请重新拍摄」**，无 job 卡片
- 进一步：点「截图保存」→ toast `截图暂不可用：材质贴图加载中，请稍后重试`
- 切换「墙面自动隐藏」触发场景重建后再试，仍同样提示 → 计数不随重建恢复
- 控制台无贴图失败 warning；网络全部 200

### 归因（源码级，未改码）
`ThreeView.tsx:317-335` 的 `texWatch` 对每个 material version 订阅前 `texLoadRef.current.pending++`，靠 `cachedTexture` 的 onLoad/onError 回调配平；但 `createSlotMaterial` 与 `texWatch` 对**同一 material version 多次调用**（多个 GLB slot / 墙面饰面重复绑定）。`cachedTexture`（`threeMaterials.ts:70-91`）对同一 key 的**已完成**条目同步回放 `opts.onLoad` 配平；对**在途**条目把回调 push 进 `onLoads`，加载完成时 splice 一次性触发。

疑点：某些 `texWatch` 订阅对应的缓存 key 与 `createSlotMaterial` 实际加载 key 不一致（如 `rotationDeg` 规范化、repeat 参数差异），或 `settled` 的 `generation` 守卫把跨代回调丢弃后没有重新订阅——导致 pending 永久 >0。生产 bundle 不给探针，无法在运行时直接读 `texLoadRef`，但 UI toast 已明确给出 `材质贴图加载中` 的 reason，说明 `evaluateSceneReady` 的 `textures.pending > 0` 命中。

### 用现成生产方案复测（排除自建 fixture 嫌疑）
- 用户指出交接有现成项目/方案；改用「东海岸」项目 `325aa839-c833-4db2-a9bc-8a87b2c437c1` / 方案 `cf327d3a-1408-4c37-88b2-64ecc3d497c7`（此前快照已验证 GLB/贴图全 200）
- 等待加载完成后点「截图保存」→ 仍 `截图暂不可用：材质贴图加载中，请稍后重试`
- 网络请求复核：全部 20+ GLB、KTX2、texture 均 **200**（含影石/仿草坪/瓷砖法线、9 张植物 ktx2、9 个模型 GLB）
- 结论：**排除了「自建 fixture 不完整」的可能，确证 T1 代码回归**

### 场景 3-5
- 场景 3（贴图 404）未单独跑：场景 2 已暴露所有拍照路径被拦，无法区分 404 与 pending
- 场景 4（纯白墙不误判）、场景 5（旧 revision 缓存）未跑：场景 2 FAIL 使任何「应放行」类断言均无法通过

## 结论
- T1 **冷启动 fail-closed 语义已上线生效**（场景 1 PASS）
- 但 **T1 在正常明tex 加载完成后错误地持续拦截拍照/AI 输入**（场景 2 FAIL），属于新引入回归；ChatGPT 裁定的「浏览器 E2E」不满足，不能宣告生产验收
- 建议：优先修 `texWatch` 的 pending 配平（改为对缓存条目状态查询而非自行计数，或在 `settled` 去 generation 守卫并做幂等扣减），补单测覆盖「同一 material version 多次订阅 + 跨代重建」，再重新部署复测
