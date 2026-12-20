import { checkOutput, parseReview } from '../../src/ai/evaluation/checks';
import { EVAL_CASES } from '../../src/ai/evaluation/cases';

describe('evaluation checks', () => {
  it('requires a genre prefix on every distinct idea', () => {
    const check = [{ kind: 'seedFormat' as const, count: 2 }];
    expect(checkOutput({ text: '[科幻] 船长寻找失踪的船员。\n[现实] 老师决定重开学校。', calls: [] }, check)[0].pass).toBe(true);
    expect(checkOutput({ text: '船长寻找失踪的船员。\n[现实] 老师决定重开学校。', calls: [] }, check)[0].pass).toBe(false);
  });
  it('checks card identity and title together', () => {
    const checks = [{ kind: 'card' as const, category: '人物', title: '陆昭', id: 'char-1' }];
    const output = { text: '', calls: [{ name: 'emit_cards', args: { items: [
      { id: 'char-1', categoryName: '人物', title: '锦衣卫', contentMd: '身份：修船工' },
    ] } }] };
    expect(checkOutput(output, checks)[0].pass).toBe(false);
    output.calls[0].args.items[0].title = '陆昭';
    expect(checkOutput(output, checks)[0].pass).toBe(true);
  });
  it('rejects malformed or out-of-range reviews', () => {
    expect(parseReview('{"logic":6,"causality":3,"consistency":4,"instruction":5,"evidence":"理由"}')).toBeNull();
    expect(parseReview('not json')).toBeNull();
    expect(parseReview('{"logic":4,"causality":3,"consistency":4,"instruction":5,"evidence":"理由"}')?.logic).toBe(4);
  });
  it('has unique case IDs and checks', () => {
    expect(new Set(EVAL_CASES.map(c => c.id)).size).toBe(EVAL_CASES.length);
    expect(EVAL_CASES.every(c => c.checks.length > 0)).toBe(true);
  });
});
