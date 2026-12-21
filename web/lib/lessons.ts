// Lesson text and quizzes for the Learn tab. One lesson per id in LESSON_IDS, same order.
// Keep facts general and lasting: no tax rates, no fee rates, no live numbers.
import { LESSON_IDS, type LessonId } from "./lessonMeta";

export interface Lesson {
  id: LessonId;
  title: string;
  icon: string;
  minutes: number;
  summary: string;
  sections: { heading: string; body: string }[];
  tryIt?: { text: string; tab: "market" | "portfolio" | "coach" };
  quiz: { q: string; options: string[]; answer: number; explain: string }[];
}

export const LESSONS: Lesson[] = [
  {
    id: "what-is-a-share",
    title: "What is a share?",
    icon: "🧩",
    minutes: 3,
    summary: "Owning a small slice of a company, and why its price goes up and down.",
    sections: [
      {
        heading: "A slice of a company",
        body: "A company can split its ownership into lakhs or crores of small pieces called shares. When you buy one share, you own a tiny slice of that business. If the company grows and earns more, your slice can become worth more.",
      },
      {
        heading: "Why prices move",
        body: "A share's price is set by buyers and sellers. When more people want to buy than sell, the price goes up. When more people want to sell, it goes down.",
      },
      {
        heading: "What changes people's minds",
        body: "News, results and mood all matter. A company's earnings (its profit report, usually every quarter) can move the price a lot. So can news about its industry, the economy or the whole world.",
      },
      {
        heading: "Dividends",
        body: "Some companies share part of their profit with shareholders as a dividend, paid as cash per share. Dividends are never guaranteed. A company can raise, cut or skip them.",
      },
    ],
    tryIt: { text: "Open the Market tab and look at how each company's price changed today.", tab: "market" },
    quiz: [
      {
        q: "If you own one share of a company, what do you own?",
        options: ["A loan you gave the company", "A tiny slice of the company", "A fixed monthly salary from it", "A guarantee you will make money"],
        answer: 1,
        explain: "A share is a small piece of ownership in the business.",
      },
      {
        q: "Many more people want to buy a stock than sell it. What usually happens?",
        options: ["The price goes up", "The price goes down", "The price stays exactly the same"],
        answer: 0,
        explain: "When buyers outnumber sellers, they bid the price higher.",
      },
      {
        q: "Which statement about dividends is true?",
        options: ["Every company must pay one", "They are paid only to the company's founders", "A company can raise, cut or skip them"],
        answer: 2,
        explain: "Dividends depend on the company's choice and its profits, so they are never guaranteed.",
      },
    ],
  },
  {
    id: "nse-bse-nifty",
    title: "NSE, BSE and the Nifty",
    icon: "🏛️",
    minutes: 4,
    summary: "Where Indian shares trade, who watches over them, and what the Nifty and Sensex mean.",
    sections: [
      {
        heading: "Two big exchanges",
        body: "In India, shares trade mainly on two stock exchanges: the NSE (National Stock Exchange) and the BSE (BSE Ltd, once called the Bombay Stock Exchange). An exchange is a marketplace that matches buyers with sellers. Many big companies are listed on both.",
      },
      {
        heading: "SEBI, the referee",
        body: "SEBI (the Securities and Exchange Board of India) is the regulator. It makes rules to keep the market fair and to protect investors. Exchanges and brokers have to follow its rules.",
      },
      {
        heading: "Nifty 50 and Sensex",
        body: "An index tracks a group of stocks to show how the market is doing overall. The Nifty 50 follows 50 large companies on the NSE. The Sensex follows 30 large companies on the BSE.",
      },
      {
        heading: "When the market is open",
        body: "Normal trading runs from 9:15 AM to 3:30 PM IST, Monday to Friday. A short pre-open session starts at 9:00 AM to help set the opening price. The market is closed on weekends and on exchange holidays.",
      },
      {
        heading: "Demat and T+1",
        body: "Your shares are kept in electronic form in a demat account, opened through a broker. India uses T+1 settlement: the shares and money change hands one working day after the trade.",
      },
    ],
    tryIt: { text: "Check the market status at the top of the screen, then see how the Nifty is doing in the Market tab.", tab: "market" },
    quiz: [
      {
        q: "Who is the regulator of India's stock market?",
        options: ["The NSE", "SEBI", "Your broker", "The Nifty 50"],
        answer: 1,
        explain: "SEBI sets the rules; the NSE and BSE are exchanges that follow them.",
      },
      {
        q: "What does the Nifty 50 track?",
        options: ["50 large companies on the NSE", "30 large companies on the BSE", "Every company in India", "The 50 cheapest shares"],
        answer: 0,
        explain: "The Nifty 50 is an index of 50 large NSE companies; the Sensex tracks 30 on the BSE.",
      },
      {
        q: "When does normal trading run on a weekday?",
        options: ["24 hours a day", "9:00 AM to 5:00 PM IST", "9:15 AM to 3:30 PM IST"],
        answer: 2,
        explain: "Normal trading is 9:15 AM to 3:30 PM IST, after a short pre-open session from 9:00 AM.",
      },
    ],
  },
  {
    id: "order-types",
    title: "Order types",
    icon: "🧾",
    minutes: 4,
    summary: "Market, limit and stop-loss orders, plus orders you place when the market is closed.",
    sections: [
      {
        heading: "Market order",
        body: "A market order says: buy or sell right now at the best price available. It fills fast, but you don't control the exact price. In a fast-moving stock the price can shift a little before it fills.",
      },
      {
        heading: "Limit order",
        body: "A limit order sets your price. A buy limit fills only at your price or lower, and a sell limit only at your price or higher. If the price never reaches your limit, the order just waits and may not fill.",
      },
      {
        heading: "Stop-loss order",
        body: "A stop-loss order protects you from a big fall. You set a trigger price below today's price, and if the stock drops to it, the order sells. It helps you cap a loss without watching the screen all day.",
      },
      {
        heading: "After-market orders (AMO)",
        body: "Many brokers let you place an after-market order (AMO) while the market is closed. It waits and goes to the exchange when the market opens. The opening price can be different from the last price you saw.",
      },
    ],
    tryIt: { text: "Open a stock in the Market tab and try placing a limit order below today's price.", tab: "market" },
    quiz: [
      {
        q: "You want to buy right away and don't mind a small change in price. Which order fits?",
        options: ["Market order", "Limit order", "Stop-loss order"],
        answer: 0,
        explain: "A market order fills right away at the best price on offer.",
      },
      {
        q: "You place a buy limit order at ₹500 and the price stays above ₹520 all day. What happens?",
        options: ["It buys at ₹520", "It waits and does not fill", "It turns into a market order", "It buys at ₹500 anyway"],
        answer: 1,
        explain: "A buy limit fills only at your price or lower, so it keeps waiting.",
      },
      {
        q: "What is a stop-loss order mainly for?",
        options: ["Buying more when prices rise", "Getting a dividend sooner", "Limiting how much you can lose if the price falls"],
        answer: 2,
        explain: "A stop-loss sells when the price drops to your trigger, which caps the loss.",
      },
    ],
  },
  {
    id: "reading-charts",
    title: "Reading a price chart",
    icon: "📈",
    minutes: 4,
    summary: "Lines, green and red days, ranges, volume and timeframes, in plain words.",
    sections: [
      {
        heading: "The line chart",
        body: "A line chart joins up a stock's price over time, left (older) to right (newer). Rising lines mean the price went up, falling lines mean it went down. It's the simplest way to see the story so far.",
      },
      {
        heading: "Green day or red day",
        body: "The previous close is the last price from the last trading day. If today's price is above it, it's a green day (up); below it, a red day (down). The day range shows today's lowest and highest prices so far.",
      },
      {
        heading: "52-week high and low, and volume",
        body: "The 52-week high and low are the highest and lowest prices over the past year. They show where today's price sits in a bigger picture. Volume is how many shares were traded; a big move on high volume means many people took part.",
      },
      {
        heading: "Timeframes and a warning",
        body: "You can zoom out (a year) or zoom in (a day), and the same stock can look very different. A chart shows only what already happened. It cannot tell you what the price will do next.",
      },
    ],
    tryIt: { text: "Open any stock in the Market tab and switch between chart timeframes.", tab: "market" },
    quiz: [
      {
        q: "Today's price is below the previous close. What kind of day is it?",
        options: ["A green day", "A red day", "A holiday"],
        answer: 1,
        explain: "Below the previous close means the stock is down today, shown in red.",
      },
      {
        q: "What does volume tell you?",
        options: ["How loud the market is", "The company's total profit", "How many shares were traded", "The highest price this year"],
        answer: 2,
        explain: "Volume counts how many shares changed hands in a period.",
      },
      {
        q: "A stock's chart has gone up for six months. What does that prove about next month?",
        options: ["Nothing; a chart shows the past, not the future", "It will keep going up", "It will surely fall next"],
        answer: 0,
        explain: "Past prices can't promise future prices; a trend can stop or flip at any time.",
      },
    ],
  },
  {
    id: "profit-and-loss",
    title: "Profit and loss",
    icon: "💹",
    minutes: 4,
    summary: "Average buy price, paper vs booked profit, % return, and checking yourself against the Nifty.",
    sections: [
      {
        heading: "Your average buy price",
        body: "If you buy the same stock more than once at different prices, your average buy price is the total you paid divided by the number of shares. For example, 10 shares at ₹100 and 10 at ₹120 gives an average of ₹110.",
      },
      {
        heading: "Unrealized vs realized",
        body: "Unrealized P&L is profit or loss on paper, on shares you still hold. It changes every time the price moves. Realized P&L is locked in when you actually sell.",
      },
      {
        heading: "Percent return",
        body: "% return = profit ÷ amount invested × 100. Making ₹1,000 on ₹10,000 is a 10% return. Percent makes it easy to compare trades of different sizes.",
      },
      {
        heading: "Compare with the Nifty",
        body: "A benchmark is something to compare against. If your portfolio is up 5% but the Nifty 50 is up 8% over the same time, the overall market did better than your picks. Beating the benchmark is hard, even for experts.",
      },
    ],
    tryIt: { text: "Open your Portfolio and find your average price and profit or loss on each holding.", tab: "portfolio" },
    quiz: [
      {
        q: "You buy 10 shares at ₹200 and 10 more at ₹300. What is your average buy price?",
        options: ["₹200", "₹250", "₹300", "₹500"],
        answer: 1,
        explain: "Total paid is ₹5,000 for 20 shares, so the average is ₹250.",
      },
      {
        q: "Your shares are up ₹2,000 but you haven't sold. What kind of profit is that?",
        options: ["Realized", "Guaranteed", "Unrealized"],
        answer: 2,
        explain: "Profit on shares you still hold is unrealized; it can change until you sell.",
      },
      {
        q: "You invested ₹20,000 and made ₹1,000. What is your % return?",
        options: ["5%", "10%", "20%"],
        answer: 0,
        explain: "₹1,000 ÷ ₹20,000 × 100 = 5%.",
      },
    ],
  },
  {
    id: "diversification",
    title: "Don't put all your eggs in one basket",
    icon: "🧺",
    minutes: 3,
    summary: "Spreading money across companies and sectors so one bad surprise doesn't sink you.",
    sections: [
      {
        heading: "What diversification means",
        body: "Diversification means spreading your money across many different investments. If one company has a bad year, the others can soften the blow. It lowers risk, though it can't remove it.",
      },
      {
        heading: "Sectors",
        body: "A sector is a group of similar businesses, like banks, IT, pharma or energy. Stocks in the same sector often move together because the same news hits them all. Owning several sectors spreads that risk.",
      },
      {
        heading: "Concentration risk",
        body: "Putting most of your money into one stock or one sector is called concentration. It can feel exciting when it goes up. But one piece of bad news can then hurt your whole portfolio.",
      },
      {
        heading: "Index funds, the simple idea",
        body: "An index fund buys all the stocks in an index, like the Nifty 50, in one go. You get lots of companies across sectors without picking each one. Its return follows the index, up or down.",
      },
    ],
    tryIt: { text: "Look at your Portfolio and count how many different sectors you own.", tab: "portfolio" },
    quiz: [
      {
        q: "Why do people diversify?",
        options: ["To guarantee a profit", "So one bad stock doesn't hurt everything", "To pay fewer taxes"],
        answer: 1,
        explain: "Spreading money out lowers the damage any single stock can do, but it guarantees nothing.",
      },
      {
        q: "Which portfolio is the most concentrated?",
        options: ["5 stocks from 5 sectors", "An index fund", "90% of the money in one bank stock", "10 stocks from 4 sectors"],
        answer: 2,
        explain: "Most of the money riding on one stock is high concentration risk.",
      },
      {
        q: "What does an index fund do?",
        options: ["Buys all the stocks in an index", "Picks only the best stock each day", "Promises a fixed return"],
        answer: 0,
        explain: "An index fund holds the stocks in an index, so its return follows that index.",
      },
    ],
  },
  {
    id: "risk-and-stop-loss",
    title: "Risk and the stop-loss",
    icon: "🛡️",
    minutes: 4,
    summary: "Only risk what you can afford, size your trades, set a stop-loss, and watch out for FOMO.",
    sections: [
      {
        heading: "Risk only what you can afford",
        body: "Any stock can fall, sometimes a lot. In real life, only invest money you won't need soon and can afford to see drop. That's why practising with virtual money first is smart.",
      },
      {
        heading: "Position size",
        body: "Position size is how much money you put into one trade. Many careful investors keep each position a small part of their total. Then one bad trade is a lesson, not a disaster.",
      },
      {
        heading: "Using a stop-loss",
        body: "Decide before you buy how much you're willing to lose, then set a stop-loss at that price. If the stock falls there, you exit instead of hoping it comes back. A stop-loss can fill below your trigger if the price drops very fast.",
      },
      {
        heading: "Volatility and FOMO",
        body: "Volatility means how wildly a price swings. More volatile stocks can rise fast but fall fast too. FOMO (fear of missing out) makes people chase a stock after it has already jumped, which is often a costly move.",
      },
    ],
    tryIt: { text: "Pick a stock you own and protect it with a stop-loss order.", tab: "portfolio" },
    quiz: [
      {
        q: "What is position size?",
        options: ["The number of companies in India", "How much money you put into one trade", "The height of a chart"],
        answer: 1,
        explain: "Position size is the amount you commit to a single trade.",
      },
      {
        q: "When is the best time to decide your stop-loss price?",
        options: ["Before you buy", "After the stock has fallen a lot", "Never; stocks always come back"],
        answer: 0,
        explain: "Planning your exit before you buy keeps emotions out of the decision.",
      },
      {
        q: "A stock jumped 20% this week and everyone is talking about it. What is chasing it out of fear of missing out called?",
        options: ["Diversification", "Settlement", "Dividend", "FOMO"],
        answer: 3,
        explain: "FOMO pushes people to buy after a big jump, often near the top.",
      },
    ],
  },
  {
    id: "costs-and-emotions",
    title: "Costs, taxes and your emotions",
    icon: "🧠",
    minutes: 4,
    summary: "Every trade has costs, profits are taxed, and fear and greed are the real enemies.",
    sections: [
      {
        heading: "Trading isn't free",
        body: "Real trades come with charges: brokerage, Securities Transaction Tax (STT), exchange fees, stamp duty and GST. The exact rates change over time and differ by broker, so always check your broker's charges page. In this game, every trade costs a simple 0.1% to keep it realistic.",
      },
      {
        heading: "Profits are taxed",
        body: "In India, profit from selling shares is taxed as capital gains. The tax rate depends on how long you held the shares before selling. Rules change, so check the latest from the Income Tax Department or a tax expert.",
      },
      {
        heading: "Over-trading",
        body: "Buying and selling very often adds up charges, and each trade has to earn back its costs first. Many beginners lose money just from trading too much. Fewer, well-thought-out trades usually work better.",
      },
      {
        heading: "Fear, greed and the long term",
        body: "Fear makes people sell in a panic when prices fall. Greed makes them buy too much when prices are rising. Having a plan and thinking in years, not days, helps you stay calm.",
      },
    ],
    tryIt: { text: "Ask the coach how charges affect a small trade.", tab: "coach" },
    quiz: [
      {
        q: "Which of these is a real charge on share trades in India?",
        options: ["STT (Securities Transaction Tax)", "A Nifty entry fee", "A dividend fee paid to SEBI"],
        answer: 0,
        explain: "STT is charged on share trades, along with brokerage and other fees.",
      },
      {
        q: "What decides how profit from selling shares is taxed?",
        options: ["Your age", "How long you held the shares", "The colour of the chart"],
        answer: 1,
        explain: "The tax on capital gains depends on the holding period, and the rules can change.",
      },
      {
        q: "Why can trading very often hurt your returns?",
        options: ["The market closes early for you", "SEBI blocks your account", "Charges add up on every trade", "Shares stop paying dividends"],
        answer: 2,
        explain: "Each trade has costs, so lots of trades eat into any profit.",
      },
    ],
  },
];

// Safety check in development: lessons must match LESSON_IDS exactly, in order.
if (process.env.NODE_ENV !== "production") {
  const ids = LESSONS.map((l) => l.id).join(",");
  if (ids !== LESSON_IDS.join(",")) console.warn("LESSONS do not match LESSON_IDS");
}

export function lessonById(id: string): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}
