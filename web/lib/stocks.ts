// The stock universe for the game: well-known, liquid NSE companies.
// `yahoo` is the Yahoo Finance symbol used to fetch prices.
export type Sector =
  | "IT" | "Banking" | "Finance" | "Energy" | "FMCG" | "Auto" | "Pharma"
  | "Metals" | "Telecom" | "Infra" | "Consumer" | "Cement" | "Power";

export interface StockInfo {
  symbol: string;   // NSE symbol shown to players
  yahoo: string;    // Yahoo Finance symbol
  name: string;
  sector: Sector;
  blurb: string;    // one plain line a beginner can understand
}

export const STOCKS: StockInfo[] = [
  { symbol: "RELIANCE", yahoo: "RELIANCE.NS", name: "Reliance Industries", sector: "Energy", blurb: "Oil refining, Jio telecom and Reliance Retail under one roof." },
  { symbol: "TCS", yahoo: "TCS.NS", name: "Tata Consultancy Services", sector: "IT", blurb: "India's largest IT services company, building software for global clients." },
  { symbol: "INFY", yahoo: "INFY.NS", name: "Infosys", sector: "IT", blurb: "IT services and consulting for companies around the world." },
  { symbol: "HCLTECH", yahoo: "HCLTECH.NS", name: "HCL Technologies", sector: "IT", blurb: "IT services, engineering and software products." },
  { symbol: "WIPRO", yahoo: "WIPRO.NS", name: "Wipro", sector: "IT", blurb: "IT services and consulting." },
  { symbol: "TECHM", yahoo: "TECHM.NS", name: "Tech Mahindra", sector: "IT", blurb: "IT services, with a big telecom client base." },
  { symbol: "HDFCBANK", yahoo: "HDFCBANK.NS", name: "HDFC Bank", sector: "Banking", blurb: "India's largest private sector bank." },
  { symbol: "ICICIBANK", yahoo: "ICICIBANK.NS", name: "ICICI Bank", sector: "Banking", blurb: "Large private bank: loans, cards and deposits." },
  { symbol: "SBIN", yahoo: "SBIN.NS", name: "State Bank of India", sector: "Banking", blurb: "India's biggest bank, majority owned by the government." },
  { symbol: "KOTAKBANK", yahoo: "KOTAKBANK.NS", name: "Kotak Mahindra Bank", sector: "Banking", blurb: "Private bank with broking and insurance arms." },
  { symbol: "AXISBANK", yahoo: "AXISBANK.NS", name: "Axis Bank", sector: "Banking", blurb: "Private sector bank serving people and businesses." },
  { symbol: "BAJFINANCE", yahoo: "BAJFINANCE.NS", name: "Bajaj Finance", sector: "Finance", blurb: "Consumer loans, EMI cards and lending." },
  { symbol: "HINDUNILVR", yahoo: "HINDUNILVR.NS", name: "Hindustan Unilever", sector: "FMCG", blurb: "Soaps, shampoos, tea and other everyday products." },
  { symbol: "ITC", yahoo: "ITC.NS", name: "ITC", sector: "FMCG", blurb: "Cigarettes, packaged foods, paper and agri-business." },
  { symbol: "NESTLEIND", yahoo: "NESTLEIND.NS", name: "Nestle India", sector: "FMCG", blurb: "Maggi, Nescafe, KitKat and more." },
  { symbol: "BRITANNIA", yahoo: "BRITANNIA.NS", name: "Britannia Industries", sector: "FMCG", blurb: "Biscuits, bread and dairy." },
  { symbol: "MARUTI", yahoo: "MARUTI.NS", name: "Maruti Suzuki", sector: "Auto", blurb: "India's biggest car maker." },
  { symbol: "M&M", yahoo: "M&M.NS", name: "Mahindra & Mahindra", sector: "Auto", blurb: "SUVs, tractors and farm equipment." },
  { symbol: "BAJAJ-AUTO", yahoo: "BAJAJ-AUTO.NS", name: "Bajaj Auto", sector: "Auto", blurb: "Motorcycles and three-wheelers." },
  { symbol: "EICHERMOT", yahoo: "EICHERMOT.NS", name: "Eicher Motors", sector: "Auto", blurb: "Maker of Royal Enfield motorcycles." },
  { symbol: "SUNPHARMA", yahoo: "SUNPHARMA.NS", name: "Sun Pharmaceutical", sector: "Pharma", blurb: "India's largest drug maker." },
  { symbol: "DRREDDY", yahoo: "DRREDDY.NS", name: "Dr. Reddy's Laboratories", sector: "Pharma", blurb: "Generic medicines sold in India and abroad." },
  { symbol: "CIPLA", yahoo: "CIPLA.NS", name: "Cipla", sector: "Pharma", blurb: "Medicines, especially for breathing conditions." },
  { symbol: "TATASTEEL", yahoo: "TATASTEEL.NS", name: "Tata Steel", sector: "Metals", blurb: "One of the world's big steel makers." },
  { symbol: "JSWSTEEL", yahoo: "JSWSTEEL.NS", name: "JSW Steel", sector: "Metals", blurb: "Large Indian steel producer." },
  { symbol: "BHARTIARTL", yahoo: "BHARTIARTL.NS", name: "Bharti Airtel", sector: "Telecom", blurb: "Airtel mobile, broadband and DTH." },
  { symbol: "LT", yahoo: "LT.NS", name: "Larsen & Toubro", sector: "Infra", blurb: "Builds roads, metros, power plants and factories." },
  { symbol: "ASIANPAINT", yahoo: "ASIANPAINT.NS", name: "Asian Paints", sector: "Consumer", blurb: "India's largest paint company." },
  { symbol: "TITAN", yahoo: "TITAN.NS", name: "Titan Company", sector: "Consumer", blurb: "Tanishq jewellery, Titan watches and eyewear." },
  { symbol: "ULTRACEMCO", yahoo: "ULTRACEMCO.NS", name: "UltraTech Cement", sector: "Cement", blurb: "India's largest cement maker." },
  { symbol: "NTPC", yahoo: "NTPC.NS", name: "NTPC", sector: "Power", blurb: "India's largest power producer, government owned." },
  { symbol: "POWERGRID", yahoo: "POWERGRID.NS", name: "Power Grid Corporation", sector: "Power", blurb: "Runs the power lines that carry electricity across India." },
  { symbol: "ONGC", yahoo: "ONGC.NS", name: "Oil & Natural Gas Corp", sector: "Energy", blurb: "Finds and produces oil and gas, government owned." },
  { symbol: "COALINDIA", yahoo: "COALINDIA.NS", name: "Coal India", sector: "Energy", blurb: "World's largest coal miner, government owned." },
];

export const INDEX = { symbol: "NIFTY 50", yahoo: "^NSEI", name: "Nifty 50" } as const;

export const STOCK_BY_SYMBOL: Record<string, StockInfo> = Object.fromEntries(
  STOCKS.map((s) => [s.symbol, s]),
);

export const SECTORS: Sector[] = Array.from(new Set(STOCKS.map((s) => s.sector)));
