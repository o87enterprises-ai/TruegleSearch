
describe('blocked channels on rows with no byline (search-found videos)', () => {
  const { isBlockedChannel } = require('../config/blockedChannels');
  test('the channel name in the title is enough when there is no byline', () => {
    expect(isBlockedChannel({ author: null, title: 'CUPID SHARE PRICE ANALYSIS TODAY | STOCK MARKET INDIA' })).toBe(true);
  });
  test('a named publisher writing about that market is left alone', () => {
    expect(isBlockedChannel({ author: 'CNBC Television', title: 'Stock market India rallies' })).toBe(false);
    expect(isBlockedChannel({ author: null, title: 'Stocks close lower' })).toBe(false);
  });
});
