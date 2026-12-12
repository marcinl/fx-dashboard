import type { CandleRepository } from "../db/candleRepository.js";
import type { SourceRegistry } from "../sources/registry.js";
import type { Candle, Granularity, PriceTick } from "../types.js";
import { findPairDefinition } from "../config/defaults.js";
import type { ConnectionStatusTracker } from "./connectionStatus.js";

export class UnknownPairError extends Error {
  constructor(symbol: string) {
    super(`Unknown currency pair: ${symbol}`);
  }
}

/**
 * Orchestrates turning a pair symbol into candle/price data, regardless of
 * which underlying source serves it: sources with native OHLC history are
 * queried live (and mirrored into the SQLite cache); sources without it are
 * served entirely from the locally-aggregated candle cache.
 */
export class CandleService {
  constructor(
    private sources: SourceRegistry,
    private repository: CandleRepository,
    private status: ConnectionStatusTracker,
  ) {}

  async getCandles(pairSymbol: string, granularity: Granularity, count: number): Promise<Candle[]> {
    const pair = findPairDefinition(pairSymbol);
    if (!pair) throw new UnknownPairError(pairSymbol);
    const source = this.sources.get(pair.sourceId);

    if (!source.supportsHistoricalCandles || source.tickBuiltGranularities?.includes(granularity)) {
      return this.repository.getCandles(pair.symbol, granularity, count);
    }

    try {
      const candles = await source.getCandles({ pair, granularity, count });
      this.repository.upsertCandles(pair.symbol, granularity, candles);
      this.status.report(source.id, true);
      return candles;
    } catch (err) {
      this.status.report(source.id, false, (err as Error).message);
      const cached = this.repository.getCandles(pair.symbol, granularity, count);
      if (cached.length > 0) return cached;
      throw err;
    }
  }

  /** Polls the latest price for a pair; used by the refresh scheduler and the on-demand refresh button. */
  async refreshPair(pairSymbol: string): Promise<PriceTick> {
    const pair = findPairDefinition(pairSymbol);
    if (!pair) throw new UnknownPairError(pairSymbol);
    const source = this.sources.get(pair.sourceId);

    try {
      const { bid, ask, time } = await source.getLatestPrice(pair);
      const price = (bid + ask) / 2;
      this.status.report(source.id, true);
      if (!source.supportsHistoricalCandles) {
        this.repository.appendTick(pair.symbol, time, price);
      } else if (source.tickBuiltGranularities?.length) {
        this.repository.appendTick(pair.symbol, time, price, source.tickBuiltGranularities);
      }
      return { symbol: pair.symbol, price, bid, ask, time };
    } catch (err) {
      this.status.report(source.id, false, (err as Error).message);
      throw err;
    }
  }
}
