/* 选题领航 topic-pilot —— 内置样例数据
 * 由 05-原型/app.js 的数据段导出，保证原型与 MVP 的样例一致。
 */
window.SAMPLE = {
  direction: '人工智能对就业与劳动力市场的影响',
  papers: [
    { id: 'p01', label: '郑世林等·2023', object: '中国劳动力薪资', data: 'CFPS 微观面板 2010–2020', method: '双重差分', finding: '生成式 AI 提高常规岗位替代风险，压低其薪资增速', limitation: '未区分企业规模' },
    { id: 'p02', label: '李晓宇·叶初升·2023', object: '省级人工智能发展水平', data: '工业机器人存量＋企业年报文本', method: '指数构建＋面板回归', finding: 'AI 测度指数在地区间差异显著', limitation: '指标口径未统一' },
    { id: 'p03', label: '李静等·2023', object: '制造业就业结构', data: '中国工业企业数据库', method: '固定效应', finding: '智能化提高高技能就业占比，压低低技能占比', limitation: '未识别技能适配机制' },
    { id: 'p04', label: '陈瑛等·2023', object: '劳动力再配置', data: '人口普查＋流动人口监测', method: '份额移动法', finding: 'AI 推动劳动力向服务业再配置', limitation: '未覆盖平台就业' },
    { id: 'p05', label: '李力行·莫怡青·2023', object: '性别就业差异', data: 'CFPS', method: '双重差分', finding: '数字技术扩大性别就业差距', limitation: '未区分岗位任务属性' },
    { id: 'p06', label: '蔡昉·2023', object: '就业质量', data: '宏观统计', method: '描述性分析', finding: '主张以社会保障体系承接 AI 冲击', limitation: '无因果识别' },
    { id: 'p07', label: '廖婉晴等·2024', object: '劳动力需求', data: '招聘平台职位文本', method: '文本分类＋双重差分', finding: '大语言模型冲击降低文案类岗位需求', limitation: '平台样本有偏' },
    { id: 'p08', label: '龙莹·赵浩然·2023', object: '制造业就业', data: '省级面板 2011–2021', method: '系统 GMM', finding: '机器人应用在短期内抑制制造业就业', limitation: '省级数据平均化' },
    { id: 'p09', label: '李小瑛·谭宗佳·2024', object: '劳动者经验价值', data: '招聘数据', method: '回归', finding: 'AI 削弱中等经验者的工资溢价', limitation: '未测技能结构' },
    { id: 'p10', label: 'Brynjolfsson 等·2023', object: '美国就业暴露度', data: '职位任务数据', method: '暴露度指数', finding: '高暴露岗位集中在高薪职业', limitation: '暴露度不等于替代' },
    { id: 'p11', label: 'Humlum·Vestergaard·2025', object: '丹麦劳动力', data: '全量行政数据', method: '事件研究', finding: '生成式 AI 采用尚未显著改变总体就业', limitation: '观测期偏短' },
    { id: 'p12', label: 'Acemoglu·2024', object: '宏观全要素生产率', data: '行业数据＋任务模型', method: '任务模型', finding: '未来十年 AI 对 TFP 的增幅有限', limitation: '假设较强' },
    { id: 'p13', label: 'Acemoglu·Restrepo·2020', object: '技术方向', data: '美国行业数据', method: '任务框架', finding: '过度自动化降低劳动收入份额', limitation: '未覆盖生成式 AI' },
    { id: 'p14', label: 'Acemoglu 等·2022', object: '在线招聘需求', data: 'Burning Glass 职位数据', method: '暴露度＋回归', finding: 'AI 暴露岗位的招聘需求下降', limitation: '仅美国样本' },
    { id: 'p15', label: 'Gmyrek 等·2023', object: '全球就业暴露', data: 'ILO 全球数据', method: '暴露指数', finding: '全球约四分之一岗位处于高暴露', limitation: '暴露不等于替代' },
    { id: 'p16', label: 'del Rio-Chanona 等·2024', object: '研究综述', data: '公开文献', method: '系统性综述', finding: '方法分歧大，缺统一测度', limitation: '无实证' },
    { id: 'p17', label: 'N02·2023', object: '中国制造业', data: '行业面板', method: '面板回归', finding: '机器人提升生产率但抑制就业', limitation: '行业口径较粗' },
    { id: 'p18', label: 'N10·2025', object: '职业任务结构', data: 'O*NET 中国化任务库', method: '任务分解', finding: '例行任务被替代，非常规任务互补', limitation: '任务映射有噪声' },
    { id: 'p19', label: 'N17·2026', object: '高等教育远期暴露', data: '专业×职业映射', method: '暴露率测度', finding: '高暴露专业毕业生远期就业满意度更低', limitation: '样本偏年轻' }
  ],
  failed: [{ id: 'p20', label: 'W11_ILO_扫描件·2021', reason: '这份 PDF 是扫描件，读不出文字' }],
  gaps: [
    {
      id: 'G1', type: '数据缺口', confidence: '高',
      claim: '机器人渗透率的测度集中在省级或行业面板，这批文献里没有一篇给出企业级证据。',
      evidence: '19 篇有效文献中 7 篇涉及机器人渗透率，其中 7 篇使用省级或行业级数据，0 篇使用企业级数据。',
      refs: ['p02', 'p08', 'p17', 'p03'],
      implication: '省级数据把企业间异质性平均掉，无法识别规模分化与技能溢价在企业内的差异。',
      queries: ['工业机器人 企业级 渗透率 微观数据', 'firm-level robot adoption China', '上市公司 机器人 文本测度 技能溢价']
    },
    {
      id: 'G2', type: '结论冲突', confidence: '中',
      claim: '机器人与就业的关系出现方向相反的结论，且没有一篇解释分歧来源。',
      evidence: '龙莹·赵浩然（2023）报告短期抑制就业；N02（2023）报告生产率上升但就业下降；Humlum·Vestergaard（2025）在丹麦数据上未发现显著变化。三者样本层级与观测窗口不同。',
      refs: ['p08', 'p17', 'p11'],
      implication: '分歧可能来自测量层级与时间窗口，而不是真实效应差异。缺一篇把三者放在同一框架下对齐的研究。',
      queries: ['机器人 就业 结论差异 元分析', 'robot adoption employment meta-analysis', '跨国 机器人 就业 面板 对齐']
    },
    {
      id: 'G3', type: '时效缺口', confidence: '高',
      claim: '多数实证的数据截至 2021–2022 年，生成式 AI 大规模商用之后的窗口没有被覆盖。',
      evidence: '19 篇中 11 篇的数据截止年份早于 2022 年；仅 1 篇覆盖 2023 年之后，且样本为丹麦。',
      refs: ['p01', 'p04', 'p08', 'p11'],
      implication: '生成式 AI 的冲击路径不同于工业机器人，沿用旧窗口的结论外推风险高。',
      queries: ['生成式人工智能 就业 2023 之后 数据', 'generative AI employment post-2022', 'ChatGPT 发布 劳动力市场 准自然实验']
    },
    {
      id: 'G4', type: '机制缺口', confidence: '中',
      claim: '多数研究停在总量效应，没有拆开任务替代与任务重组两条通道。',
      evidence: '19 篇中 14 篇以就业总量或工资均值为因变量；仅 2 篇使用任务层面的中介变量，且未做通道分解。',
      refs: ['p03', 'p09', 'p18'],
      implication: '总量效应的符号取决于两条通道的相对强弱，不拆通道就无法解释缺口2 的冲突。',
      queries: ['任务替代 任务重组 中介效应', 'task displacement task reinstatement', 'AI 就业 机制 分解']
    },
    {
      id: 'G5', type: '对象缺口', confidence: '中',
      claim: '平台就业者与灵活就业者没有被单独识别，全部混在服务业或自雇口径里。',
      evidence: '19 篇中 0 篇以平台就业者为独立研究对象；4 篇提到「非标准就业」，但未单独估计。',
      refs: ['p04', 'p05', 'p07'],
      implication: '平台就业是 AI 调度与算法管理的典型场景，混在总量里会低估冲击。',
      queries: ['平台就业 算法管理 收入', 'platform work algorithmic management wages', '灵活就业 人工智能 冲击 微观数据']
    },
    {
      id: 'G6', type: '方法缺口', confidence: '低',
      claim: '识别策略以面板固定效应为主，缺少可信的准自然实验。',
      evidence: '19 篇中 12 篇使用面板固定效应或 GMM；仅 3 篇使用双重差分，且处理组定义较粗。',
      refs: ['p02', 'p08', 'p17'],
      implication: '固定效应难以排除同期冲击，因果解释力有限；缺一个外生冲击作为识别来源。',
      queries: ['机器人 补贴 政策 断点回归', 'AI 采用 外生冲击 双重差分', '企业智能化 试点 政策评估']
    }
  ],
  topics: [
    { id: 'T1', gapId: 'G1', title: '企业机器人渗透率与技能溢价的再检验——基于上市公司年报文本', question: '企业层面机器人应用是否放大了高技能与低技能员工的工资差距？', hypothesis: '渗透率每提高 10%，技能溢价扩大 3–5%，且在高融资约束企业更明显。', dataSource: 'CSMAR 上市公司年报（2010–2024）＋ IFR 行业机器人存量', method: '文本构建渗透率＋双向固定效应＋融资约束异质性', novelty: '把省级渗透率下沉到企业，回应「平均化」局限', risk: '文本测度效度需人工抽检；IFR 行业到企业的映射有噪声', feas: { data: 4, method: 3, effort: 3 } },
    { id: 'T2', gapId: 'G1', title: '机器人渗透率测度的层级偏差：省级、行业级与企业级的对比研究', question: '同一地区同一行业内，不同层级的渗透率测度会导致多大的就业效应估计差异？', hypothesis: '省级测度会低估就业效应绝对值 30% 以上。', dataSource: '工业企业数据库＋省级机器人存量＋海关数据', method: '同一模型换三套测度＋蒙特卡洛模拟', novelty: '把「测量层级」本身作为研究对象', risk: '数据年份较早，需说明外推边界', feas: { data: 3, method: 4, effort: 3 } },
    { id: 'T3', gapId: 'G2', title: '同一框架下对齐机器人与就业的三组相反结论', question: '样本层级与观测窗口能在多大程度上解释已有结论的分歧？', hypothesis: '统一到企业级、统一窗口后，三组结论的差异缩小一半以上。', dataSource: '复现三篇原文数据＋中国工业企业数据库', method: '预注册复现＋敏感性分析', novelty: '以「复现＋对齐」回应文献冲突，少见但审稿友好', risk: '原文数据可得性不确定', feas: { data: 2, method: 4, effort: 4 } },
    { id: 'T4', gapId: 'G2', title: '机器人冲击的短期与长期效应：基于事件研究的分期估计', question: '机器人在采用后第 1 年与第 5 年的就业效应是否反号？', hypothesis: '短期抑制、长期回补，净效应接近零。', dataSource: '上市公司＋机器人进口海关数据', method: '事件研究＋交错处理组', novelty: '用时间维度解释符号冲突', risk: '处理时点识别依赖进口数据质量', feas: { data: 3, method: 4, effort: 4 } },
    { id: 'T5', gapId: 'G3', title: '生成式 AI 商用后的岗位需求变化：基于招聘文本的断点回归', question: 'ChatGPT 发布是否在职位需求上形成结构性断点？', hypothesis: '文案与初级分析岗需求下降 15–25%，技术岗上升。', dataSource: '招聘平台职位文本（2019–2025）', method: '断点回归＋岗位任务分类', novelty: '把发布时点当作外生冲击，覆盖最新窗口', risk: '平台样本代表性有限', feas: { data: 4, method: 3, effort: 3 } },
    { id: 'T6', gapId: 'G3', title: '旧窗口结论的外推边界：机器人研究能否解释生成式 AI', question: '工业机器人与生成式 AI 的冲击路径在任务维度上是否同构？', hypothesis: '两者在常规任务上同向，在认知任务上反向。', dataSource: '两套暴露度指数＋文献元数据', method: '元回归＋任务维度对照', novelty: '直接检验「旧结论能否外推」这一默认假设', risk: '元回归对文献质量敏感', feas: { data: 4, method: 3, effort: 2 } },
    { id: 'T7', gapId: 'G4', title: '任务替代与任务重组：AI 就业效应的通道分解', question: '总量就业效应中，替代通道与重组通道各占多少？', hypothesis: '替代通道占 60%，重组通道占 40%，且行业差异显著。', dataSource: 'O*NET 中国化任务库＋企业微观数据', method: '中介效应＋结构分解', novelty: '把「通道」做成可估计的对象', risk: '任务库映射误差会传导到分解结果', feas: { data: 3, method: 3, effort: 4 } },
    { id: 'T8', gapId: 'G4', title: '技能适配的中介作用：谁在被 AI 替代', question: '技能适配程度是否决定了个体被替代的概率？', hypothesis: '适配度高的劳动者替代概率低 40%，且效应在中年组更强。', dataSource: 'CFPS＋职业任务属性', method: '生存分析＋中介模型', novelty: '把「适配」从背景变量提升为核心机制变量', risk: 'CFPS 职业编码颗粒度较粗', feas: { data: 3, method: 3, effort: 3 } },
    { id: 'T9', gapId: 'G5', title: '算法调度下的平台就业者收入波动', question: '平台算法调度强度如何影响骑手与司机的收入稳定性？', hypothesis: '调度强度每提高一档，收入波动率上升 8–12%。', dataSource: '平台订单数据或问卷（需自采）', method: '面板回归＋工具变量', novelty: '把平台就业者从服务业口径中单独拎出来', risk: '数据获取难度高，需提前联系平台或做问卷', feas: { data: 2, method: 3, effort: 5 } },
    { id: 'T10', gapId: 'G5', title: '灵活就业的 AI 暴露度测度：一个补充口径', question: '现有暴露度指数在灵活就业群体上是否系统性偏低？', hypothesis: '按现行口径低估 15–20 个百分点。', dataSource: '公开招聘数据＋灵活就业调查', method: '指数重算＋敏感性分析', novelty: '以「测度修正」为贡献，工作量可控', risk: '灵活就业样本量可能不足', feas: { data: 3, method: 4, effort: 3 } },
    { id: 'T11', gapId: 'G6', title: '智能制造试点政策作为外生冲击的就业效应评估', question: '试点政策带来的机器人应用是否因果性地改变了就业？', hypothesis: '试点城市制造业就业下降 5–8%，高技能岗位上升。', dataSource: '工信部试点名单＋城市面板', method: '多期双重差分＋平行趋势检验', novelty: '用政策时点替代行业渗透率，识别更干净', risk: '试点选择非随机，需做选择偏差检验', feas: { data: 5, method: 3, effort: 3 } },
    { id: 'T12', gapId: 'G6', title: '机器人进口关税变化作为工具变量的再估计', question: '用关税变化构造的工具变量能否给出更可信的就业效应？', hypothesis: 'IV 估计的效应绝对值大于 OLS 估计。', dataSource: '海关进口数据＋关税数据＋企业面板', method: '工具变量＋弱工具检验', novelty: '换识别来源，回应「固定效应不可信」的质疑', risk: '排他性约束需要论证', feas: { data: 3, method: 4, effort: 4 } }
  ]
};
