'use client';

import { useEffect, useRef } from 'react';
import {
  createChart,
  IChartApi,
  ISeriesApi,
  CandlestickData,
  HistogramData,
  LineData,
  ColorType,
  UTCTimestamp,
} from 'lightweight-charts';
import { calculateEMA } from '@/lib/indicators';
import { Kline } from '@/lib/types';
import { Loader2 } from 'lucide-react';

interface ChartPanelProps {
  klines: Kline[];
  isLoading: boolean;
  error: string | null;
}

export default function ChartPanel({ klines, isLoading, error }: ChartPanelProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const ema20SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const ema50SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  // Inisialisasi chart sekali saat komponen mount
  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: '#0B0E11' },
        textColor: '#848E9C',
      },
      grid: {
        vertLines: { color: '#1E2329' },
        horzLines: { color: '#1E2329' },
      },
      width: containerRef.current.clientWidth,
      height: 420,
      timeScale: {
        timeVisible: true,
        secondsVisible: false,
        borderColor: '#2B3139',
      },
      rightPriceScale: {
        borderColor: '#2B3139',
      },
      crosshair: { mode: 1 },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#0ECB81',
      downColor: '#F6465D',
      borderUpColor: '#0ECB81',
      borderDownColor: '#F6465D',
      wickUpColor: '#0ECB81',
      wickDownColor: '#F6465D',
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      color: '#2B3139',
    });
    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    const ema20Series = chart.addLineSeries({
      color: '#F0B90B',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const ema50Series = chart.addLineSeries({
      color: '#8B5CF6',
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    ema20SeriesRef.current = ema20Series;
    ema50SeriesRef.current = ema50Series;

    const handleResize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Update data setiap kali array klines berubah (baik dari REST maupun WebSocket)
  useEffect(() => {
    if (klines.length === 0) return;
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;

    const candleData: CandlestickData[] = klines.map((k) => ({
      time: (k.openTime / 1000) as UTCTimestamp,
      open: k.open,
      high: k.high,
      low: k.low,
      close: k.close,
    }));

    const volumeData: HistogramData[] = klines.map((k) => ({
      time: (k.openTime / 1000) as UTCTimestamp,
      value: k.volume,
      color: k.close >= k.open ? 'rgba(14, 203, 129, 0.5)' : 'rgba(246, 70, 93, 0.5)',
    }));

    const closes = klines.map((k) => k.close);
    const ema20Values = calculateEMA(closes, 20);
    const ema50Values = calculateEMA(closes, 50);

    const ema20Data: LineData[] = klines
      .map((k, i) => ({ time: (k.openTime / 1000) as UTCTimestamp, value: ema20Values[i] }))
      .filter((d) => !isNaN(d.value));

    const ema50Data: LineData[] = klines
      .map((k, i) => ({ time: (k.openTime / 1000) as UTCTimestamp, value: ema50Values[i] }))
      .filter((d) => !isNaN(d.value));

    candleSeriesRef.current.setData(candleData);
    volumeSeriesRef.current.setData(volumeData);
    ema20SeriesRef.current?.setData(ema20Data);
    ema50SeriesRef.current?.setData(ema50Data);
  }, [klines]);

  return (
    <div className="relative rounded-lg border border-[#2B3139] bg-[#0B0E11] p-2">
      {(isLoading || error) && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0B0E11]/80">
          {isLoading && (
            <div className="flex items-center gap-2 text-sm text-gray-400">
              <Loader2 size={16} className="animate-spin" />
              Memuat data candlestick...
            </div>
          )}
          {error && <p className="text-sm text-[#F6465D]">{error}</p>}
        </div>
      )}
      <div className="mb-2 flex items-center gap-4 px-2 text-xs">
        <span className="flex items-center gap-1.5 text-gray-400">
          <span className="h-0.5 w-3 bg-[#F0B90B]" /> EMA 20
        </span>
        <span className="flex items-center gap-1.5 text-gray-400">
          <span className="h-0.5 w-3 bg-[#8B5CF6]" /> EMA 50
        </span>
      </div>
      <div ref={containerRef} className="w-full" />
    </div>
  );
}
