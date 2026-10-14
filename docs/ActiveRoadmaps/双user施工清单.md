# 双user施工清单——user 运行时登记制（2026-10-11 立项定稿）

> 一句话：femo 剧本里从此不写 user——剧本只写流程，谁拿上都能跑；user id 是运行时事实，开演时登记、演出中冻结、台账里可查。人类这边全面对齐 AI 那边已经走完的演员制。

> 改动横跨引擎、驿站、投影中心、web 宿主。动工前先读本清单与各模块守则；每完成一刀实时更新本清单（全局纪律 §九）。仓库现有未提交改动是隔壁窗口的活，动工前等它落账。

---

## 一、这场改造要达成什么（裁决与作者原话）

**核心裁决：把 User 当 Session 用。** AI 席的绑定方式是「@actor ↔ 某宿主某会话」（web 宿主已落地），人类席完全同构：「@actor ↔ 某 user id」。user id 之于人类 actor，就是 session id 之于 AI actor。

**可见性两本账，各管各的（2026-10-11 二次拍板定稿）**：

- **戏内可见性归 actor_scope 和 soul_scope**——由节点 scope 表达式决定「戏里谁能看见这段」，AI 人类一视同仁。
- **user_scope 管的是参与权**——哪个人类用户拥有或参与了这段记录、有权查看这段记录。Chronica 支持多 user 共用同一个数据库：一个 user 自己参与的剧本当然有权查看，别的 user 跑的剧本无权查看。所以 user_scope 不分节点、不分 AI 人类，**每一行都抄当前运行 Job 里登记的全部人类 user_id**。

作者原话（逐字，2026-10-11）：

- 「user id不应该写死在femo里，femo应该是普适的可社区分享的，写了user id就没法分享了，应该是谁拿上都能跑的。」
- 「按照这个道理，femo也不应该有meta.owner这个字段写在femo里，应该是运行时才登记实际的user是谁。」
- 「人类user id可以类比于AI session id或者model id。」
- 「femo剧本强调的是流程，比如搭了个狼人杀femo，不管哪个、哪几个人类user来玩，femo本身不变。但是femo运行时产生的对话才与user挂钩，他们翻记录翻chronica的时候会说，这个节点的话当时是我说的。」
- 「Human Actor 没绑定 User，那就相当于 AI Actor 没有绑定 Session，那是跑不起来的。我们现在把 User 当 Session 用。」
- 「我们可以记住投影中心的登录 User，然后人类 Actor 默认就这个 User 呗。」
- 「（scope:self）actor scope 和 soul scope 里面，就写他自己就好了。」
- 「投影中心如果不登录，就要求登录一下吧，至少输入一个 User ID。」
- 「引擎找 Mailbox 只告诉他 actor 是谁。哪怕有两个人类 actor，也只告诉他 actor 是谁。然后 Mailbox 自己查账，去找正确的 User 投递。」
- 「（standalone）我们不是说人类席在投影中心吗？Stand Alone 也在投影中心显示呀。那人类席就还放到投影中心呗。就是投影中心设置的那个 User 就好了。」
- 「戏内角色的那种可见性，是通过 Actor 和 Soul 来决定的。而 User Scope 是什么呢，它指的就是哪个人类用户拥有或参与了这段记录，哪个人类用户有权查看这段记录。」

@ 纪律（femoCompiler 守则 §四已立）：**@ 是演员名字的第一个字，任何环节不摘也不加**。本清单所有涉 actor 的存取传递照此办理。

## 二、定稿拍板（2026-10-11，逐条有主）

1. **两边都直接绑 actor**：AI=actor↔宿主会话（web 已落地；dsh/zcode 暂不管，另账）；人类=actor↔user id。
2. **台账加 actor_scope 列**（dialog、react_steps 两表）：存节点 scope 表达式展开出的 @actor 名单。存法与 soul_scope 同构——剧本 scope 写了谁就存谁；节点 prompt/showprompt 的可见性跟节点 scope 走（既有拍板，actor_scope 一并遵守）；scope:self → actor_scope 与 soul_scope 都只写发言者自己（soul_scope 有 soul 才写）；人类 actor 与 AI actor 在 actor_scope 里一视同仁；有 soul 存 soul_scope，没 soul 就空着。
3. **读侧全员可见豁免定稿**：无 user_scope、无 soul_scope、无 actor_scope 的行=全员可见；任何一个 scope 非空，就按各自的匹配通道判。
4. **mailbox 全线找 actor，user 由驿站查账**：引擎产信只报 actor（有几个人类 actor 都一样），不背 user；驿站/投递层自己查演员登记账，把 user 标对、把信送到正确的人面前（人类信的投递终点=投影中心等待席，按 user 点亮）。
5. **语法退役直接炸**：human 的 `source` 字段与 `source:0` 解析期一律报错；meta.owner 一并退役（解析期报错，老剧本随后批量改掉——作者拍板「刀 D 落下，就直接炸吧，我们之后把老剧本也改掉就好了」）。无管理员视角不再需要——直接用 Actor 视角（这个角色能见到的 scope），要看全场切上帝视角。
6. **台账 user 两列的分工**：user_id 列（发言者身份）——human 发言行=登记账里该 actor 的 user_id，直接抄；user_scope 列（参与权）——**所有行**（AI 发言、人类发言、prompt/showprompt、幕后行）都抄当前 Job 登记的全部人类 user_id 集合。
7. **投影中心多 user**：共用一个网页，各设备的身份缓存在各自浏览器（localStorage）；不登录就要求登录（至少输入一个 User ID）；登录的 user 是人类 actor 绑定的缺省。
8. **没绑 user 的人类 actor 跑不起来**（类比 AI 没绑 session）——开演前校验，缺谁报谁。
9. **standalone 也走投影中心**：人类席不搞匿名 stdin——standalone 的戏同样显示在投影中心，人类席用的就是投影中心设置的那个 User。

## 三、现状地基与过渡态乱象

已落（2026-10-10 五个提交）：台账 actor 列（发言行落执行者）；信封 actor 随行格（只入账不路由）；@ 纪律；演员绑定账 actor-preferences.json（键=@actor 全名，type=ai/human，**human 型条目 user_id 字段已留位**）；AI 料包产信改寄双读（演员定格账 cast/actor-<场次>.json 优先、cast 老账兜底）。

要拆的过渡态乱象（改的就是这些）：

- 人类等待信的 soul 格装的是 **scope 清单排序后的第一个人**，不是执行者——信上说「@Eve」实际在等 @猫猫说话；收件格恒寄导演会话，没按人寄。
- 引擎拼身份时 human 的 user 取自剧本 source 字段、缺了回退 meta.owner 第一人——user 身份写死在剧本里的正身。
- scope 解析里 human 没 source 没 soul 时两头不进，可见性上凭空消失。
- 台账读侧认领显示名时，人类行按行上 user_id 认亲（正是回退 owner 的产物）、兜底按 soul_id——actor 列落地后该直接按 actor 列认领。
- mailbox 收件过滤只认 soul，不认 actor。

## 四、施工分刀（按依赖顺序）

> **施工进度（2026-10-11 深夜连跑）**：五刀全部落码落账——刀A c0f9642、刀B da53009、刀C c03a260、刀D 7d81e1d、刀E 712632e，测试夹具随刀 1e4e4ad、kwarg 随改一笔。**全量 pytest（-n 6）567 过**；余红全部为在案既有账：job_manager 两红（AGENTS 在案）、town_structure/old_snapshot（提速提交在案）、resume_module_par_exit（HEAD 干净 worktree 四跑二红实锤既有 flaky，与本轮无关）。三份同步已刷（dsh 构建/femoGen dist/zcode dist/WebExtension 镜像）。**遗留：金标准（双设备双 user 真演出全链）待用户验收；生效条件=投影页刷新即生效，hub/引擎侧随 daemon 下次重启装载，dsh 重载插件。**每刀的执行记录见各节。其后续落 刀F（设备登记账）、刀G（user 透镜）、刀H（人类显示名）、刀I（认领角色钮）——各节在案。

### 刀A 台账 actor_scope 列（引擎，纯加法）——已落账 c0f9642

**落点**：femoCompiler/db_utils.py（两表建表加列 + 旧库幂等 ALTER，照 actor 列 2026-10-10 的成例抄）；FEMO_scope_resolver.py（解析收尾产出第三元 actor_scope——scope 表达式展开出的 @ 名单，`all` 展开全部 actor 名，`self` 展开发言者自己；human 无 source 无 soul 凭空消失的洞在这刀里一并修掉，因为 actor 维度人人有份）；FEMO_runtime.py 的 `_raw_scope_for`（返回三元组）；save_dialog.py（`_build_scope` 出三元、两条 INSERT 各加一列）。

**裁决细节**：actor_scope 存的是 @ 全名照抄（@ 纪律）；幕后行（femo-<id>）跟节点 scope 走（既有拍板顺延到 actor 维度）；scope:self → actor_scope=[发言者 @ 名]、soul_scope=[发言者 soul（有才写）]。

**为什么不会影响别处**：新增列对旧读方透明（读侧 SQL 没取的列不存在）；旧库 ALTER 幂等；写侧三元组化只动 `_raw_scope_for` 的返回形状与其唯二消费点（save_dialog 两条链路）。

**验证**：test_actor_column 扩 actor_scope 锁 + 全量 pytest（先设 FEMO_DATA_DIR）。

### 刀B user 登记账（双 user 的正主）——已落账 da53009

**执行记录（与原计划的差异，均有依据）**：①开演缺员处置落成「响亮警告（stderr+滞留件给 main）+ 未绑席位无人能接（戏卡住）」而非硬拒绝——遵守 web 绑定对账既有拍板「少绑=warning 不拦运行」，且不打爆无绑定的存量桥级测试；未绑行 user 归属留空（诚实缺省）。②人类绑定在提名账里走 `projection` 宿主命名空间、`_cast_prefs_scoped` 对 human 型条目豁免在线过滤（人类绑定锚在 user 不在宿主，投影中心不是门铃客户端——不豁免则全滤没）。③`_hub_cast` 人类席括号名改从定格账取（owner 查名退役）。④CLI godview 以首个登记 user 的身份看。引擎收养路、定格誊写、`_get_actor_info`/台账/料包切登记账、user_scope=全场直抄，全按原计划落地。

**落点**：projection_hub.py（actor_job_entry_put/snapshot 带 type+user_id；_cast_prefs_scoped 人类豁免）；femo_api.py（create_runner 加 user_registry）；FEMO_runtime.py（登记收养、_job_users、human 分支 user 从登记取、四处落库调用点换 job_users、human_wait owner 兜底拆除）；save_dialog.py（meta_owner→job_users，user_scope=job_users 直抄）；block_collector.py（user_info 从登记账拼、owner 查库退役）；femo_bridge.py（_user_registry_for 开演收养+定格、_warn_unbound_humans 缺员警告、_hub_cast 改账）。

**验证**：test_user_registry.py 3 过（绑定全链落账/未绑定不炸/_build_scope 纯函数）+ hub selftest（新增人类豁免+user_id 誊写两把锁）全绿。

**账本形状**：不新开账本——就住在演员账里。hub 的 actor-preferences.json human 型条目 user_id 字段已留位（本刀填实它）；开演定格（projection_hub.py 演员定格段）把 human 型条目的 user_id 一起誊进 cast/actor-<场次>.json，演出中冻结、续跑收养，与 AI 席位完全同构。

**引擎收养路**：照 host_refs 的先例——常驻引擎开演装配时读定格账，把「@actor → user_id」登记表作为运行体参数传进去（femo_api 门面显式参数，宿主侧词汇注入引擎的既有通道），档案随存随收养。引擎不读 hub 文件、不认识投影中心——隔墙纪律不破。

**引擎侧落点**（动 FEMO_runtime.py 前的论证：本刀是「user 从哪来」的唯一权威切换点，source/owner 两条旧来路同时退役，不改运行体会出现新旧两个 user 源打架）：`_get_actor_info` 给 actor 加 actor 键（@ 全名，读侧 actor_scope 匹配要用）+ human 的 user 从登记账取（source/owner 回退链路拆除）；台账每行的 user_scope=全场登记 user 集合、human 发言行的 user_id=该 actor 的登记 user（save_dialog 落库口径）；料包 user_info 从登记账拼（block_collector 的 owner 查库段退役）。

**引擎不背 user 到驿站**：human_wait 事件照旧只带 actor 名——「引擎找 mailbox 只告诉他 actor 是谁」，user 的解析归驿站/投递层（刀C）。

**开演校验**：装配时剧本里每个 human actor 必须在登记账里有 user_id，缺了响亮报错、列出缺员名单、教怎么绑（引擎必须报错红线）——「没绑 user 跑不起来」的落点。standalone 的戏人类席走投影中心（拍板 9），校验同款。

**豁免**：干跑替身代答人类，无真 user——干跑不校验、user 记替身标记。

**验证**：引擎单测（登记收养/缺员报错/干跑豁免/全场 user_scope 抄写）+ 全量 pytest。

### 刀C mailbox 全线找 actor，user 驿站查账——已落账 c03a260

**执行记录**：人类等待信 soul 格翻正成执行者 @ 名（旧法 scope 排序第一人的乱象收尾）；user 由桥产信层查定格账填入信封新 user 格；收件过滤单源加 actor 过滤词（receive/withdraw/CLI 同源）；hub 等待席镜像补 user（set_waiting 查账）；AI 料包改寄加护栏——human 型条目不吃改寄（sid 格装的是 user id 非会话号）。

### 刀D 语法退役（human source 与 meta.owner，直接炸）——已落账 7d81e1d

**执行记录**：validate_retired_syntax（normalize 前扫原文，带行号报错，一次列全）；meta.owner 缺省注入 u001 一并退役（观察期注释留档）；notice+self 警告改口（无发言者无从收窄→全员可见）；femoGen 画布语法检查镜像同口径报错；语法文档全量改写；femoExamples 6 剧本+user_data 2 剧本批量清理（AI source 原样）。**在案旁账**：user_data/projects/故事接龙 的红系 2026-09-29 out: 括号退役既有账，与本刀无关，待改剧本。

### 刀E 投影中心 user 身份——已落账 712632e

**执行记录**：identity.mjs 身份层（localStorage 各设备自持）+ 登录门拦 boot；席位认 user 三态（本人亮框/别人的席只看/没主出认领钮）；认领链=写账（user_id 缺省登录 user）→hub 补定格（只补空位）→现席重标重播即时亮灯；chronica actor 列显示+--user 参与权过滤+「(我)」标注+旧 schema 降级读。**已知边界（拍板内）**：认领后引擎侧台账 user_id 归属随下一场收养（运行时登记裁法定格在开演），本场的信上 user/席位点亮即时生效。

**验收即撞两 bug，随手修（2026-10-11）**：①hub 资产白名单 `PC_FILES` 漏登记 identity.mjs——浏览器拉它 404，main.mjs 整条模块链加载失败、整页 JS 零执行，登录卡成了没有监听器的死壳（真机症状：输 User ID 按进入毫无反应）；白名单补一行，selftest 资产锁同步加 identity.mjs，需 daemon 重启装载。②`.login-gate{display:flex}` 压过 UA 的 `[hidden]` 缺省隐藏（author 规则赢同优先级 UA 规则）——模块没跑起来时死门照样满屏显示、假扮登录页；补 `.login-gate[hidden]{display:none}`，刷新即生效。教训记两笔：白名单是「新增页面文件」的隐藏第二步，拆分件落盘必须同步登记；夹具直读磁盘绕过了 hub 白名单路径，这类洞要靠真 hub 的 selftest 资产锁拦。

**产信翻正**（femo_bridge.py）：人类等待信 soul 格从「scope 第一人」改成执行者 @actor 名（与 AI 料包信同款正身化——这正是「信上角色格混用」乱象的收尾）；收件方向照 AI 料包的改寄双读走演员定格账。

**驿站查账**（常驻引擎的信柜管家/投递层，mailbox.py 不碰 hub 文件的零依赖纪律不动）：产信/投递时查演员定格账，把 actor 对应的 user_id 填进信的 user 格（信封新格，存证与过滤用）；人类信的投递终点=投影中心等待席——hub 给等待席镜像补 user（从本场定格账查，不依赖引擎事件携带），页面据此点亮。

**路由认 actor**（mailbox.py）：收件过滤正身 `_iter_receive_matches`（receive/withdraw 共用的单源）加 actor 过滤词，与 soul 并列——信上 actor 格从随行升正席；旧信无 actor 格=不过该滤（兼容）。出站方向不动（speech 信按 wait_key 喂引擎，已经是对的）。

**宿主侧**：取信方（zcode 到站取信、CLI receive）的过滤词表加 actor——dsh/zcode 暂不管，本刀只把驿站动词与 web 侧取信口的词表备好，另账宿主逐家接。

**为什么不会影响别处**：过滤词是纯收窄（多一个可选过滤参数，不带=行为不变）；产信翻正只动人类等待信一处的 soul 格取值，消费方（投影等待席走事件帧不走信、dsh 收件口按面单渲染）已核实不依赖旧值。

**验证**：test_mailbox / test_mailbox_actor 扩锁（actor 过滤/查账填 user/等待席带 user）+ 全量 pytest。

### 刀D 语法退役（human source 与 meta.owner，直接炸）

**human source 退役**：FEMO_parser.py 对 human actor 行的 `source:` 解析打标、校验段报错（报错带行号带原文带改法：「user 是运行时登记的，开演前在投影中心/侧栏绑定，剧本里不再写」）；`source:0` 连根退役。AI 的 source（模型名/source:main）**不动**——一物两名的「人类那一半」退休，AI 那一半照旧。

**meta.owner 退役**：解析期一并报错（拍板 5「直接炸」；不设观察期，存量剧本与示例随后批量改掉）。引擎全线停用——解析收尾不再补缺省 u001（host_manifest.default_user_id 调用点拆除）、`_build_scope` 不再注入 owner、料包 user_info 不再查 owner。

**user_scope 终局口径（拍板 6）**：每一行（不分 AI/人类/节点 prompt/幕后行）都抄当前 Job 登记的全部人类 user_id 集合——它是参与权不是角色可见性，role 维度的可见性归 actor_scope（刀A）与 soul_scope。

**两份闭环纪律**：femoGen 画布的语法检查镜像同步（human source / meta.owner 报错口径一致）。

**语法文档**：语法文档.md 改写 human actor 字段表（source 行退役、user 绑定指路运行时）、meta 表 owner 行退役、§source:0 段落删除（管理员视角语义改指上帝视角）、user_scope 语义段改写（参与权口径）。

**老剧本批量改**：femoExamples 示例与 user_data/projects 在役剧本摘 owner、摘 human source——刀D 落地后单独一笔做。

**验证**：test_parser 加退役报错锁 + femoGen 探针 + 全量 pytest。

### 刀E 投影中心 user 身份

**登录门**：投影页加身份层——user_id 缓存 localStorage（不同设备不同身份），没有就弹登录（至少输入一个 User ID，可选记个显示名）；hub 不存全局登录态，身份是各设备自持的。

**绑定缺省**：登录 user 就是人类 actor 绑定的缺省——人类 actor 的绑定面在投影中心（「我是 @玩家1，我的 user 是 u002」），写进演员绑定账 human 型条目；web 侧栏已有的绑定 UI 照旧服务 AI 席。

**等待席按 user 点亮**：hub 给等待席镜像补 user（刀C，从本场定格账查）→ 页面按「席位 user == 我的登录 user」点亮输入席；未对上的席看得见（戏还是要看的）但输入框不亮。多 user 同屏各亮各的席，双 user 同场自此成立。

**交卷带 user**：hub.human_input 从等待席镜像取 user 随信入账（驿站知道谁交的卷）；台账 human 发言行 user_id=登记账直抄（刀B），信上 user 格与账对账。

**翻记录**：chronica 两幕呈现加 actor 列显示（另一 AI 清单 E 项顺路做掉）+ 按登录 user 标注「我说的」；user_scope 参与权过滤（多 user 共库时只翻自己参与的本）动这刀时与作者对一下权限面的边缘（无人类 actor 的戏 user_scope 全空，谁能看）。

**验证**：hub selftest + 投影页夹具真页断言（登录门/席位过滤/交卷带 user）+ 全量 pytest。金标准：两台设备两个 user 登录，同场双人类戏，各自席各自亮、各自交卷，台账 chronica 分得清谁说的。

### 刀F 设备登记账——登录要有实体，交卷/认领按登记 user 对号——已落账（2026-10-11 深夜）

**裁决依据（作者原话，逐字，2026-10-11 验收刀E 时拍板）**：

- 「我想了想，我们还需要一个 User 账本，各个设备登记的是哪个 User，得在 Data 那边记一下。」
- 「比如说一局狼人杀有两个 User 在玩。轮到谁说话，那是不能乱的呀。如果所有人都能收到所有其他人的人类节点信，他替别人说了话怎么办？登记的还是他自己的名字呢。」
- 「我想输入了用户名之后，应该存在那个用户和设备绑定的账本里，同时也存到设备浏览器的缓存里，这样这个输入和进入就不是空壳子了，它不就有东西了嘛，后面 mailbox，如果按用户找人，就也能找到了。」

**为什么不是 Mailbox 也不是已有任何一本账的职责（归属三问过堂）**：驿站查的
一直是演员定格账（actor↔user，刀B/C 已通——「呼叫正确的 User」不依赖设备
账）；这本账管的是「哪台设备是谁」，登记动作天然发生在 hub 门面（登录门、
WS 连接都在那），换宿主重接它还是 hub 的活——归投影数据面新开一本
`logins.json`，谁也不侵。

**落法**：

1. **登记**：设备首次登录生成随机设备号（localStorage `femoDeviceId`，与
   User ID 并排自持，换 user 不换设备号）；登录门放行后与每次（重）连各报
   一次——页面走 WS `ctrl:user-login`（file:// 直开 fetch 全废，WS 单通道
   才「从任何地方打开都完整可用」；重连重报=last_seen 跟着新鲜、hub 重启后
   账本由设备重连自动续上），REST `POST /api/user-login` 同函数留程序化用。
   账本形状 `{"seq":N,"devices":{dev_id:{user_id,name,last_seen}}}`，同
   cast/actor 两账成例：现读盘、原子落盘、同设备重报整条覆盖。
2. **交卷闸**：`hub.human_input` 加 `device_id`——席位有主才闸：设备的登记
   user 必须==席位 user，未登记（老页面/清缓存/换浏览器）或对不上都 403
   响亮拒收（信不进柜，页面就地显示错误可改再发）；无主席与不带 device_id
   的程序化调用不拦（老调用方零回归）。WS `ctrl:human-input` 页面恒带设备号。
3. **认领闸**：`/sessions/actor-preference` human 型绑定带 device_id 时，
   登记 user 必须==被绑 user——认领写的是「这个角色归这个人」，写错比替人
   交卷更毒（污染定格账）；web 侧栏/程序化不带 device_id 不拦。
4. **身份设置框（刀F 验收时用户点名补的 UI）**：顶栏与页尾镜像排各一颗
   「设置本机身份」钮（data-act=identity，委托分发顶/底通吃，镜像名单加一项），
   弹小框回填现值（User ID/显示名/设备号写进提示行），保存=落 localStorage +
   广播 femo-identity-changed 重发登记帧+重绘——同设备换 user 以最后一次为准
   即时生效（设备号不变）；登记上报帧形状单源 identitySyncMsg（onopen 与
   设置框同吃一份，两处各写一份必漂移）。FA user 图标现拉入库（6.5.2 官方
   路径数据，unpkg）。

**边界（拍板内明示）**：登记制不是认证——设备自报身份账本照记，蓄意冒充
（故意输别人 user id）防不住，要管住另立认证；本刀治的是「乱」（无意串线、
旧标签页、多设备混登）。

**验证**：hub selftest 全绿（独立 hub+独立数据根起独立服务面：登录落盘/覆盖/
认领闸 403 与放行/不带设备号不拦 + 交卷闸五态：别人设备/未登记/本人/无主席/
程序化）+ test_device_registry.py 4 过 + node --check 三件 + 全量 pytest。
**生效**：页面刷新即生效；hub/引擎随 daemon 重启装载。金标准：双设备双 user
真演出，替别人交卷被响亮拒收、本人正常——待用户。

### 刀G user 透镜——每个人只看见自己的等待段——已落账（2026-10-11 深夜，bacb65c）

**裁决依据（作者原话，逐字，刀F 后讨论拍板）**：

- 「别人的等待段是整个隐藏。别人不说话就当从未有过这段，别人说话了之后……以发送成功的时间为准插入时间轴。似乎发送成功之后这一段才存在，发送成功后的才是真正的这一段，跟着 scope 显示。而等待段其实是应该特殊处理的，他不是真正的段，这样就很顺溜了，每个人只看见自己的等待段。」
- 「透镜这一刀应该是落在任何人类视角处，人类视角的特殊处理——只看见自己的等待段。上帝视角不吃 user 透镜，上帝视角看见一切等待段。」
- 「未认领的席对'已登录但未领身份'的用户可见。已登录但领过别的身份的，当然不是这个身份啦，所以他也应该不可见。」
- 「身份戳你就写页面自报的 user id 吧，其实登记账本来就来自这里呀。」

**落法（hub 单点管可见性，页面只加显示）**：

1. **连接身份戳**：_Sub 加 user 槽；?u= 随连接 URL 首签——快照在握手即推、
   user-login 帧赶不上首屏，身份必须连接自带（首访的时序坑由 wsUrl() 改函数
   解：每次 connect 现算，登录门放行后才有身份）。user-login 帧保留（喂
   logins.json 登记账），身份设置框保存后改签并整屏重同步（等待帧+快照重推）。
2. **透镜单源判据 _seat_visible_to**：上帝视角（god/god:*）豁免全见；无身份
   连接豁免全见（dsh 投影窗/旧客户端/REST 零回归）；有主席只有主人可见；
   无主席（未认领）只给「本场还没领人类身份」的人看（判据=演员定格账 human
   条目 user_id 对上，_viewer_has_identity）。行闸与等待帧共用这一份。
3. **等待帧按订阅者现算**：set_waiting/refresh_waiting_users 的广播从「同一份
   全场发」改 _waiting_frame_for 逐订阅者算；快照捎带 waiting 的主分支同尺
   （god:<host> 三分支本就是豁免视角照旧全量）。
4. **行透镜闸**：_apply_view_policy 加 viewer_user 参数——别人的在册等待段
   **整行扣下**（在槽矩阵之前：等待段对非主人是「从未有过的段」，剪槽没意义）；
   收口那一拍席位离册，闸自然放行，台词行回来照走 scope（零特殊处理）。广播
   两处+snapshot 下传；REST 缺省空=不过透镜（dsh 投影窗零回归）。
5. **页面**：顶栏身份铭牌 whoami（.topbtn 纯文字钮，data-act=identity 随
   mirrorRow 镜像进页尾两实例、renderWhoami 按类全场刷，点击开身份框）——
   需求原话「看投影中心当前设备绑定的是哪个 User ID」。

**边界与已知形状**：投影页默认视角是裸 god（豁免）——默认打开看见全部等待段，
个人过滤在 stage/角色视角生效；要「登录用户默认落个人视角」是另一个旋钮待拍板。
蓄意冒充防不住（登记制不是认证，与刀F 同界）。

**验证**：hub selftest 新增 ⑯ 透镜锁（god 豁免/stage-actor 只见自己/无身份连接
全见/无主席认领规则/认领翻转 u3 连无主席也不可见/收口放行/广播行逐订阅）
全绿；变异探针实证——废掉行闸同锁当场红（u1 的 stage 快照漏进别人的 w:g2）；
全量 pytest 576 过 2 红均既有账（HEAD 对照已证）；node --check 三件过；
zcode dist 已刷；仓库构建过。**生效**：投影页刷新即生效；hub 随 daemon 下次
重启装载。金标准：双设备双 user 真演出——各自的等待气泡只出现在自己页面上、
对方说话落库后按 scope 出现在自己时间轴里，待用户。


**刀G 验收补笔（2026-10-11 深夜，adff79b）**：用户重启 daemon+webAdapter 后报
「投影中心人类输入没法输入」。取证：席位镜像 seg 有两个写者——投影器 human_wait
整表推送报无世代路由键，迟到一拍把 _seg_open 让位改签的 :gN 世代 seg 冲回旧键；
重启续跑时段已开着、book.segs 重建指回旧代行、无新 seg_open 重修——席位 seg 停
旧键，页面 seatForSeg 精确对号对不上开着的 :gN 段行，停靠输入席永不渲染（实案
@人类2 恰好最后被修幸免、@人类1 中招，不对称暴露）。修=set_waiting 入账时
_seat_seg_live_fix 倒序扫账本找该键当前开着的段行改签 seg（幂等次序无关恢复
自愈）；selftest ⑯ 增补锁+探针实证。已部署重启，j2731 双席位 seg 均对齐 :g2。

### 刀H 人类显示名与上下文双名——已落账（2026-10-11 深夜）

**裁决依据（作者原话，逐字，刀G 验收后拍板）**：

- 「如果在认领本机身份的时候，写了显示名，那么人类席的 actor name 还是 actor name，但后面应该有括号里是显示名。」
- 「人类在认领本机身份的时候……我们 chronica 有 user 表，让人类认领本机身份的时候，直接在 Chronica 里建立一个新的 user 条目。填的两项分别填入 user id 和 user name（user name 是显示名，如果人类填了就有，没填就留空，对于同一个 user id，如果人类后来修改了不同的显示名，就在 Chronica 里直接改 user name。）user 表里其他条目如 password 目前前端没让写，就留空。」
- 上下文条目：「不显示 soul id。第一个显示 actor name，就是剧本里的 actor name，一般一定有，特殊情况剧本里没有定义 actor 才留空。AI 和人类发言都显示 actor name。我们 chronica 现在也有 actor 这一条目了，我记得 block collector 是从 chronica 读的，可以直接读。……第二个显示 soul name：对于 AI，如果有绑定 soul，就显示 soul name，没绑定 soul 或者这个 soul 没有 name，那就留空。……对于人类，如果有绑定 user，就显示 user name，没绑定 user 或者这个 user 没写 name，那就留空。」

**落法**：

1. **登录落账 Chronica users 表**（db_utils.upsert_user + femo_api 门面）：登录/改身份这一拍建/改条目（user_id 键；显示名填了才写、改名直接改、没填保留旧名；password/profile 留空）。hub.user_login 经依赖倒置注入的 `_user_writer` 调它（HubClient local 直通/remote 无操作；测试替身不注入=只落 logins.json）。
2. **人类显示名读时叠加**（hub._compose）：账本行 actor 恒裸名（身份键纯净——绑定/定格账按全名对号），读时按 `_display_map`（定格账 human 条目 user_id → users 表 user_name，TTL 5s + 认领/登记两处写点显式失效）换成 `@人类1（猫猫）`；行 actor 与名字槽一起换。认领/改名后下一次读自动生效（写时烙名会留冲不掉的旧名——行早在认领前就写好了）。
3. **席位展示字段 actor_display**（hub._enrich_seat_user 同源）；公共层 seatWho 优先显它（actor 仍是裸名进绑定账）。
4. **上下文条目双名**（femoBridges/ContextExample.py）：条目改 `{"actor", "soul_name", "steps"}`——actor 直读 Chronica actor 列（旧行回退 actors_def 映射）；soul_name 位 AI 读 souls.soul_name、人类读 users.user_name，无绑定/无名留空；soul_id 不再进上下文。两条 SELECT 补 actor 列。
5. **并发实锤与修复**（上线首日）：upsert 初版「先查后插」在 users 表（user_id 无唯一约束）是 TOCTOU 竞态——两台设备同时重连各跑一遍，撞出两条同 id 行（生产库当场抓到，已去重清理）。改单条 `INSERT … SELECT WHERE NOT EXISTS`（语句级原子）+ 确定性回归锁（代理连接放慢查询步复现交错窗口，变异探针双向验证：老法必红、新法必绿）。

**验证**：hub selftest ⑰ 显示名锁（登录落账口被调/行读时叠加且账本恒裸名/席位 actor_display/改名后即变）全绿；test_context_entry_names.py 2/2（列直读/留空两规则/回退映射/soul_id 退场）；test_device_registry 6/6（含并发锁+变异探针）；seatWho 单测 11/11；真库实拍——生产上下文条目 `{"actor": "@GLM", "soul_name": "AI-2"}` / `{"actor": "@人类1", "soul_name": "猫猫"}`、投影行与席位均显 `@人类1（猫猫）`。**生效**：随 daemon 重启已装载（j2731 续跑在线验证）。金标准：人类改显示名后投影页与上下文同步变名，待用户。

### 刀I 认领角色钮——投影中心顶栏从「身份铭牌」换「认领入口」——已落账（2026-10-11 深夜）

**裁决依据（作者原话，逐字，2026-10-11 刀H 后拍板）**：

- 「帮我把投影中心这排小按钮改一下，这个地方不要显示名字，改成……我们在这里添加一个按钮吧。」
- 「就是对于当前剧本，如果里面有人类actor，就显示这个按钮，来选择当前设备的投影中心绑定哪个actor。」
- 「可能存在多个人类actor，可以是下拉菜单，只能选一个。如果有别人绑定过的actor，应显示（已被别人绑定）」
- 「当前设备的投影中心的user id和user name已设置，所以这个按钮可以把未绑定的角色认领给当前user id。」

**落法（本刀的架构点=名单的来路：解析权在引擎，桥只捎带，hub 只存，页面只显示）**：

1. **名单来路**：桥在 flow_start 现场从 script.actors 的 type 格摘出 human 型 @名清单
   （@ 全名照抄、剧本声明序），随花名册一起进 hub（set_cast 加 humans 参数）——
   与花名册**同一本文件**落盘（cast.json 新增 humans 格，_cast_of 同加载）、views
   载荷带给页面（新增 humans 键）。不另起第二份剧本解析（同 _hub_display 的既有
   裁决：解析权在引擎）；页面不认剧本、不解析剧本，名单全从 hub 来。老调用方/
   程序化 set_cast 不捎 humans=库里原值不动（防冲掉已有名单）；显式空表=这剧本
   没有人类角色（清）。跨宿主复用模式（HubClient → /hub-register kind=cast）同拍捎带。
2. **页面**（仅投影中心顶栏）：刀G 的身份铭牌（.whoami 纯文字钮）整件退役——用户
   拍板「这个地方不要显示名字」；原位换成「认领角色」钮（.topbtn.iconbtn.actorbtn、
   剧场面具图标），只在当前剧本有人类 actor 时现身（hidden 起步，refreshActorBtn
   按类全场刷、顶/底镜像两实例同吃；整场回放视角不显）。本机身份改由两处看：
   身份钮（人像图标）的设置框，与认领菜单头一行「本机身份 猫猫（u001）」。
3. **认领链**：下拉列剧本全部人类角色 × 演员绑定账现取（/sessions/actor-preferences）
   ——没主的可点、自己的标「（我）」、别人绑的置灰「（已被别人绑定）」（用户原话
   逐字）。点条目=写 /sessions/actor-preference（host=projection、sid=user_id、
   type=human、user_id=本机登录身份、device_id 随行）——与席位认领钮
   （composer.ihumanClaim）同一条链，刀E 的「认领即刻生效」伴生（补定格+现席重播）
   原样吃到。「只能选一个」是账的机制性保证（提名制一席一格：同一 user 提新角色
   撤旧格），改绑即旧角色当场放回可认领。
4. **抢绑闸**（hub 单点，页面置灰之外的那道实闸）：human 型认领带 device_id 时，
   目标角色已有别人（或 AI 席位）的当选绑定 → 409 响亮拒收（错误原话带绑定者）；
   自己已绑的照常放行（改绑落回同一格）。不带 device_id 的老调用方不拦（与刀F
   认领闸同口径，web 侧栏/程序化零回归）。

**验证**：hub selftest 全绿（新增 humans 落盘/重启恢复/不捎不动/空表清 + 抢绑闸四态：
别人抢 409 / 本人重报放行 / 没主可认 / AI 席绑定同样不可抢）+ **变异探针**实证
（拆掉抢绑闸同锁当场红：409 变 200，探针后文件原样还原）+ test_cast_hub_seeding
新增落盘锁 + test_script_humans 桥级 e2e（真桥开「1 AI + 2 人类」的戏 → /views
载荷 humans 恰为两个人类，AI 不收）+ pc-claim-menu 单测 6/6 + **夹具真页**（无头
Edge：假 WS 喂 views、假 REST 供绑定账读写）18 断言全过——铭牌退场/钮现身且顶底
镜像/顶栏不带名字/三态下拉/置灰点不动/认领写账载荷全字段/就地翻「（我）」+钮点亮+
页尾同刷/改绑放回旧角色/重复点不重复写账/服务端拒绝菜单内响亮且解锁可重试/全程
零 JS 报错 + 全量 pytest 579 过 5 红（job_manager 三、town_structure、
old_snapshot——均经 HEAD 干净 worktree 逐一同款复红，既有账与本刀无关）+ 仓库构建
过 + zcode dist 与 WebExtension 镜像已刷。

**生效**：投影页刷新即生效；hub/桥随 daemon 下次重启装载。**边界（在案）**：名单随
开演登记——加此键之前开的场（cast.json 无 humans 格）不显认领钮；daemon 重启后续跑/
重开一场即录上。**金标准**：双设备双 user 同场各自点顶栏认领钮选各自的人类角色——
已被对方绑定的那条置灰「（已被别人绑定）」，认领后席位即时点亮，待用户。

## 五、遗留问号（已清）

- ~~无人类 actor 的戏（user_scope 全空）在 chronica 多 user 共库下谁能看~~——**已定稿（2026-10-11 深夜拍板）：所有 User 可见**。user_scope 全空=无参与权门槛，翻记录不拦。

## 六、验收铁律

单测/自检全绿不算完：真实演出目检是金标准——双设备双 user 真开一场双人类戏，全链（登录→绑定→开演→各自等待席→各自交卷→台账分清→chronica 标注）走通才算验收完（全局纪律 §八）。
