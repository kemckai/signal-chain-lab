/** Shared selection for the dome visualizer and its transport controls. */
export const VISUAL_VIEWS: string[] = ["Dome Rings", "Waveform", "Spectrum", "VU"];
export const VISUAL_COLORS: string[] = ["White", "Pink", "Red", "Black", "Yellow"];

export class SignalChainLabVisualization {
    static view: number = 0;
    static color: number = 0;
    static revision: number = 0;
    static onChange: ((view: number, color: number) => void) | null = null;

    static set(view: number, color: number): void {
        this.view = ((Math.round(view) % VISUAL_VIEWS.length) + VISUAL_VIEWS.length) % VISUAL_VIEWS.length;
        this.color = ((Math.round(color) % VISUAL_COLORS.length) + VISUAL_COLORS.length) % VISUAL_COLORS.length;
        this.revision++;
        if (this.onChange) {
            this.onChange(this.view, this.color);
        }
    }

    static cycleView(): void {
        this.set(this.view + 1, this.color);
    }

    static cycleColor(): void {
        this.set(this.view, this.color + 1);
    }

    static colorIndex(name: string): number {
        const i = VISUAL_COLORS.indexOf(name);
        return i >= 0 ? i : 0;
    }
}
