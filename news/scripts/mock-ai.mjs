// Offline stand-in for tests (MOCK_AI=1). Never used in production.
export function mock(prompt) {
  if (prompt.includes('news quiz')) {
    const words = [...prompt.matchAll(/^\[(\d)\] (.+)$/gm)].map(m => [Number(m[1]), m[2].split(/\s+/).slice(0, 2).join(' ')]);
    return JSON.stringify({ questions: words.slice(0, 5).map(([i, w]) => ({ post: i, question: `सवाल ${i + 1}?`, options: [w, 'विकल्प ख', 'विकल्प ग', 'विकल्प घ'], answer: 0, explain: 'परीक्षण।' })) });
  }
  if (prompt.includes('{"seoTitle":"","description":""}')) {
    const line = k => (prompt.split('\n').find(l => l.startsWith(k)) || '').slice(k.length).trim();
    const q = (prompt.match(/^- "([^"]+)"/m) || [])[1] || line('Main keyword:');
    const cut = (s, n) => s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n));
    const facts = prompt.split('Facts in the article (use ONLY these):\n')[1].split('\n\nWrite:')[0].replace(/\s+/g, ' ');
    return JSON.stringify({ seoTitle: cut(`${q}: ${line('Headline on the page:')}`, 58), description: cut(facts, 155) });
  }
  if (prompt.includes('"choice"')) return '```json\n{"choice":0,"topic":"Test topic","angle":"Explains the test topic.","focusKeyword":"test topic today","keywords":["test topic","topic news"]}\n```';
  const para = n => `Paragraph ${n} explains a different part of the story with specific detail drawn from the cited reports, covering who was involved, what changed and why readers in India and abroad are following it closely this week.`;
  return JSON.stringify({
    title: 'Test Topic Today: What Happened and Why Everyone Is Talking About It',
    description: 'A clear explainer on the test topic: what happened today, the India angle, the global reaction and what to watch next.',
    tags: ['test', 'news'], intro: [para(1), para(2)],
    sections: Array.from({ length: 7 }, (_, i) => ({ heading: `Section ${i + 1}: an important question`, paragraphs: [para(`${i}a`), para(`${i}b`), para(`${i}c`), para(`${i}d`)] })),
    takeaways: ['First point.', 'Second point.', 'Third point.'],
    readerImpact: ['Readers who follow this story should check the original reports linked below for every detail.', 'Nothing changes for ordinary readers until the officials confirm the next step.']
  });
}
