/* 选题领航 topic-pilot —— 提示词
 * 三段：逐篇抽取、缺口合成、选题生成。
 * 全部要求只输出 JSON，解析端会剥掉围栏。
 */
window.TP_PROMPTS = (function () {
  'use strict';

  var EXTRACT_SYSTEM = [
    '你是文献信息抽取员。你的任务是把一篇论文的开头部分压成六个字段。',
    '只输出一个 JSON 对象，不要输出任何解释、前言或 Markdown 围栏。',
    '字段：object（研究对象）、data（数据来源与年份）、method（识别策略或方法）、finding（主要结论）、limitation（作者自陈局限或明显短板）。',
    '每个字段不超过 40 个汉字。原文没写就填「未提及」。不许推断，不许补充原文没有的信息。'
  ].join('\n');

  function extractUser(direction, title, text) {
    return [
      '研究方向：' + direction,
      '文献标题：' + title,
      '',
      '以下是这篇论文的正文片段（已截断）：',
      '"""',
      text,
      '"""',
      '',
      '请输出 JSON：{"object":"","data":"","method":"","finding":"","limitation":""}'
    ].join('\n');
  }

  var GAP_SYSTEM = [
    '你是研究缺口分析员。你拿到一批文献的结构化矩阵，要找出这批文献合起来暴露出的空白。',
    '只输出一个 JSON 对象，不要解释，不要 Markdown 围栏。',
    '缺口分六类：对象缺口、数据缺口、方法缺口、机制缺口、结论冲突、时效缺口。',
    '规则：',
    '1. 缺口是跨文献推断，不是某一篇的局限。evidence 必须写成「N 篇中 M 篇……，0 篇……」这样的计数句。',
    '2. refs 只能引用矩阵里真实存在的编号，至少 2 个，最多 5 个。',
    '3. 一共给 5 到 8 条，六类尽量覆盖，不要六条都写同一类。',
    '4. claim 一句话说清，不超过 50 字；implication 说明为什么这构成缺口，不超过 60 字。',
    '5. confidence 取「高」「中」「低」之一；证据充分给高，只有个别线索给低。',
    '6. queries 给 2 到 3 条中英文检索式，供用户自行核对。'
  ].join('\n');

  function gapUser(direction, rows) {
    return [
      '研究方向：' + direction,
      '',
      '文献矩阵（共 ' + rows.length + ' 条，每行一篇）：',
      JSON.stringify(rows, null, 0),
      '',
      '输出 JSON：{"gaps":[{"type":"","claim":"","evidence":"","refs":["p01","p02"],"implication":"","queries":["",""],"confidence":"高"}]}'
    ].join('\n');
  }

  var TOPIC_SYSTEM = [
    '你是研究选题顾问，服务对象是准备开题的研究生。',
    '只输出一个 JSON 对象，不要解释，不要 Markdown 围栏。',
    '为每条缺口生成恰好 2 个可执行的选题。',
    '要求：题目要具体到能写出一篇论文；数据来源必须是真实存在的数据或明确说明需自采；方法要写清识别策略；',
    'feas 三项取 1–5 的整数：data 越高表示数据越容易拿到，method 越高表示方法越可控，effort 越高表示工作量越重。'
  ].join('\n');

  function topicUser(direction, gaps) {
    var brief = gaps.map(function (g) {
      return { id: g.id, type: g.type, claim: g.claim };
    });
    return [
      '研究方向：' + direction,
      '',
      '需要配选题的缺口：',
      JSON.stringify(brief, null, 0),
      '',
      '输出 JSON：{"topics":[{"gapId":"G1","title":"","question":"","hypothesis":"","dataSource":"","method":"","novelty":"","risk":"","feas":{"data":3,"method":3,"effort":3}}]}'
    ].join('\n');
  }

  return {
    extractSystem: EXTRACT_SYSTEM,
    extractUser: extractUser,
    gapSystem: GAP_SYSTEM,
    gapUser: gapUser,
    topicSystem: TOPIC_SYSTEM,
    topicUser: topicUser
  };
})();
