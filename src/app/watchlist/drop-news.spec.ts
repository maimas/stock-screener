import {makeStock} from "./testing/fixtures";
import {isPromotional, namesCompany, parseHeadlines} from "./drop-news";

describe('isPromotional', () => {
  const promotional = [
    'Nvidia Stock Falls to $150 Per Share. Is it a Buy Now?',
    'Nvidia Stock Is Down 35% From Its High. History Suggests a $5,000 Investment Now Will Be Worth This Much by 2028.',
    'Should You Buy the Dip in Micron Stock?',
    '3 Top AI Stocks to Buy Right Now',
    'Prediction: This Chip Stock Could Soar 80% in 2027',
  ];
  const explanatory = [
    'Nvidia stock plunges 14%, wraps up longest weekly losing streak since 2008 financial crisis',
    'Micron shares tumble after memory prices fall for a third month',
    'Marvell cuts guidance as data-center orders slow',
  ];

  promotional.forEach(title => it(`treats "${title.slice(0, 48)}..." as promotion`, () => {
    expect(isPromotional(title)).toBe(true);
  }));

  explanatory.forEach(title => it(`keeps "${title.slice(0, 48)}..."`, () => {
    expect(isPromotional(title)).toBe(false);
  }));
});

describe('parseHeadlines', () => {
  const item = (title: string, source: string, link: string) =>
    `<item><title>${title} - ${source}</title><link>${link}</link><pubDate>Fri, 20 Nov 2026 21:00:00 GMT</pubDate><source url="https://example.com">${source}</source></item>`;
  const xml = `<?xml version="1.0"?><rss><channel>
    ${item('Nvidia Stock Falls to $150 Per Share. Is it a Buy Now?', 'The Motley Fool', 'https://news.example/1')}
    ${item('Nvidia stock plunges 14%, wraps up longest weekly losing streak since 2008', 'CNBC', 'https://news.example/2')}
    ${item('3 Top AI Stocks to Buy Right Now', 'Zacks', 'https://news.example/3')}
    ${item('Chip stocks slide as export rules tighten', 'Reuters', 'https://news.example/4')}
  </channel></rss>`;

  it('skips promotional articles and keeps the ones that explain the fall', () => {
    expect(parseHeadlines(xml).map(h => h.source)).toEqual(['CNBC', 'Reuters']);
  });

  it('returns the article link so the headline can be opened', () => {
    expect(parseHeadlines(xml)[0].link).toBe('https://news.example/2');
  });

  it('strips the trailing " - Source" from the title', () => {
    expect(parseHeadlines(xml)[1].title).toBe('Chip stocks slide as export rules tighten');
  });

  it('returns at most the requested number of headlines', () => {
    expect(parseHeadlines(xml, 1).length).toBe(1);
  });

  // The owner, 2026-12-28: "Why it dropped" for one stock listed headlines about two other companies.
  it('keeps only the headlines about the company, and counts to the limit after that', () => {
    expect(parseHeadlines(xml, 1, title => title.startsWith('Chip')).map(h => h.source)).toEqual(['Reuters']);
  });
});

describe('namesCompany (a headline under "Why it dropped" has to be about the company)', () => {
  const stock = (symbol: string, displayName: string) => {
    const made = makeStock({symbol});
    Object.assign(made.quote!, {displayName});
    return made;
  };
  const mp = stock('MP', 'MP Materials Corp');

  it('turns down what the owner found under MP: headlines about other companies', () => {
    expect(namesCompany('USA Rare Earth stock tumbles after share sale', mp)).toBeFalse();
    expect(namesCompany('Marvell slides as data-center orders slow', mp)).toBeFalse();
  });

  it('takes the name without its legal ending, in any capitals', () => {
    expect(namesCompany('MP Materials falls 9% as rare earth prices drop', mp)).toBeTrue();
    expect(namesCompany('Nvidia stock plunges 14%', stock('NVDA', 'NVIDIA Corporation'))).toBeTrue();
    expect(namesCompany("Amphenol's shares sink", stock('APH', 'Amphenol Corp'))).toBeTrue();
  });

  it('takes the first word of a longer name when it is the company\'s own, not a general one', () => {
    expect(namesCompany('Freeport declares force majeure at Grasberg', stock('FCX', 'Freeport-McMoRan Inc'))).toBeTrue();
    expect(namesCompany('Applied Digital sinks on share sale', stock('AMAT', 'Applied Materials Inc'))).toBeFalse();
    expect(namesCompany('Analog chip makers slide', stock('ADI', 'Analog Devices Inc'))).toBeFalse();
  });

  it('takes the symbol as a word in capitals, and a short one only where it is plainly a stock\'s', () => {
    expect(namesCompany('Why AMAT shares fell today', stock('AMAT', 'Applied Materials Inc'))).toBeTrue();
    expect(namesCompany('Labour MP quits over rare earth deal', mp)).toBeFalse();
    expect(namesCompany('Rare earth miners fall (NYSE: MP)', mp)).toBeTrue();
    expect(namesCompany('MP stock falls 9%', mp)).toBeTrue();
  });

  it('does not take a name inside another word, or a common word that is not written as a name', () => {
    expect(namesCompany('Snapchat rival sinks', stock('SNAP', 'Snap Inc'))).toBeFalse();
    expect(namesCompany('Retailers miss the target as shoppers hold back', stock('TGT', 'Target Corp'))).toBeFalse();
    expect(namesCompany('Target shares slump after weak holiday sales', stock('TGT', 'Target Corp'))).toBeTrue();
  });

  it('knows a company by the name the news uses for it', () => {
    expect(namesCompany('Google falls after antitrust ruling', stock('GOOGL', 'Alphabet Inc Class A'))).toBeTrue();
    expect(namesCompany('TSMC slides on export rules', stock('TSM', 'Taiwan Semiconductor Manufacturing Co Ltd'))).toBeTrue();
  });
});
