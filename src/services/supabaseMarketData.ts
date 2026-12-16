const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export interface StoredMarketTick { symbol:string; epoch:number; quote:number }
export interface StoredMarketCandle {
  symbol:string; interval_code:string; epoch:number;
  open:number; high:number; low:number; close:number; tick_volume:number;
}
export interface StoredIctSetup {
  id:string; symbol:string; detected_at:string; direction:"UP"|"DOWN"|"NEUTRAL";
  decision:"ENTER"|"WAIT"|"NO TRADE"; score:number|null; setup_fingerprint:string|null;
  setup_data:Record<string,unknown>;
}

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

async function readTable<T>(table:string, query:string):Promise<T[]> {
  if (!isSupabaseConfigured) return [];
  const response=await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`,{
    headers:{apikey:SUPABASE_KEY!,Authorization:`Bearer ${SUPABASE_KEY}`}
  });
  if(!response.ok) throw new Error(`Supabase read failed (${response.status})`);
  return await response.json() as T[];
}

export function getRecentStoredTicks(symbol:string,limit=500):Promise<StoredMarketTick[]> {
  return readTable("market_ticks",`select=symbol,epoch,quote&symbol=eq.${encodeURIComponent(symbol)}&order=epoch.desc&limit=${Math.min(2000,Math.max(1,limit))}`);
}
export function getStoredCandles(symbol:string,interval:string,limit=500):Promise<StoredMarketCandle[]> {
  return readTable("market_candles",`select=symbol,interval_code,epoch,open,high,low,close,tick_volume&symbol=eq.${encodeURIComponent(symbol)}&interval_code=eq.${encodeURIComponent(interval)}&order=epoch.desc&limit=${Math.min(2000,Math.max(1,limit))}`);
}
export function getRecentStoredSetups(symbol:string,limit=100):Promise<StoredIctSetup[]> {
  return readTable("ict_setups",`select=id,symbol,detected_at,direction,decision,score,setup_fingerprint,setup_data&symbol=eq.${encodeURIComponent(symbol)}&order=detected_at.desc&limit=${Math.min(500,Math.max(1,limit))}`);
}
