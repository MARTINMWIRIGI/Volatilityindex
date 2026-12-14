import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';

export interface ChartZoneBand {
  id: string;
  low: number;
  high: number;
  fillColor: string;
  borderColor: string;
  label: string;
  labelColor: string;
}

class ZoneBandRenderer implements IPrimitivePaneRenderer {
  private bands: ChartZoneBand[] = [];
  private priceToY: ((price: number) => number | null) | null = null;

  public update(bands: ChartZoneBand[], priceToY: (price: number) => number | null) {
    this.bands = bands;
    this.priceToY = priceToY;
  }

  public draw(target: {
    useBitmapCoordinateSpace: (
      cb: (scope: {
        context: CanvasRenderingContext2D;
        bitmapSize: { width: number; height: number };
        horizontalPixelRatio: number;
        verticalPixelRatio: number;
      }) => void,
    ) => void;
  }) {
    const priceToY = this.priceToY;
    if (!priceToY || this.bands.length === 0) return;

    target.useBitmapCoordinateSpace(({ context, bitmapSize, horizontalPixelRatio, verticalPixelRatio }) => {
      const ctx = context;
      ctx.save();
      for (const band of this.bands) {
        const yHighCss = priceToY(band.high);
        const yLowCss = priceToY(band.low);
        if (yHighCss === null || yLowCss === null) continue;

        const top = Math.min(yHighCss, yLowCss) * verticalPixelRatio;
        const height = Math.max(2 * verticalPixelRatio, Math.abs(yLowCss - yHighCss) * verticalPixelRatio);

        ctx.fillStyle = band.fillColor;
        ctx.fillRect(0, top, bitmapSize.width, height);

        ctx.strokeStyle = band.borderColor;
        ctx.lineWidth = Math.max(1, verticalPixelRatio);
        ctx.strokeRect(0, top, bitmapSize.width, height);

        if (band.label) {
          ctx.font = `${Math.round(10 * verticalPixelRatio)}px "JetBrains Mono", monospace`;
          ctx.fillStyle = band.labelColor;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(band.label, 8 * horizontalPixelRatio, top + 3 * verticalPixelRatio);
        }
      }
      ctx.restore();
    });
  }
}

class ZoneBandPaneView implements IPrimitivePaneView {
  private rendererImpl = new ZoneBandRenderer();

  public update(bands: ChartZoneBand[], priceToY: (price: number) => number | null) {
    this.rendererImpl.update(bands, priceToY);
  }

  public renderer(): IPrimitivePaneRenderer {
    return this.rendererImpl;
  }

  public zOrder(): 'bottom' {
    return 'bottom';
  }
}

export class ZoneBandsPrimitive implements ISeriesPrimitive<Time> {
  private bands: ChartZoneBand[] = [];
  private paneView = new ZoneBandPaneView();
  private attachedParam: SeriesAttachedParameter<Time> | null = null;

  public attached(param: SeriesAttachedParameter<Time>) {
    this.attachedParam = param;
  }

  public detached() {
    this.attachedParam = null;
  }

  public setBands(bands: ChartZoneBand[]) {
    this.bands = bands;
    this.attachedParam?.requestUpdate();
  }

  public updateAllViews() {
    const series = this.attachedParam?.series;
    if (!series) return;
    this.paneView.update(this.bands, (price: number) => series.priceToCoordinate(price));
  }

  public paneViews() {
    return [this.paneView];
  }
}
