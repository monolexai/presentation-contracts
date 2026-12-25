interface FocusDimSettingsData {
  dimIntensity: number;
  blurIntensity: number;
  transitionSpeed: number;
  focusDelay: number;
  dimPromptBox: boolean;
  dimAgents: boolean;
  dimFileInfo: boolean;
}

type BooleanSettingKey = 'dimPromptBox' | 'dimAgents' | 'dimFileInfo';

export class FocusDimSettings {
  private root: HTMLElement = document.documentElement;
  private settings: FocusDimSettingsData = {
    dimIntensity: 30,
    blurIntensity: 0,
    transitionSpeed: 3,
    focusDelay: 0,
    dimPromptBox: true,
    dimAgents: true,
    dimFileInfo: true,
  };

  init(): void {
    this.loadSettings();
    this.applyDimIntensity();
    this.applyBlurIntensity();
    this.applyTransitionSpeed();
    this.applyFocusDelay();
    this.applyLocationSettings();
    this.setupDimIntensity();
    this.setupBlurIntensity();
    this.setupTransitionSpeed();
    this.setupFocusDelay();
    this.setupLocationCheckboxes();
  }

  private loadSettings(): void {
    this.settings.dimIntensity = parseInt(localStorage.getItem("focusDimIntensity") || "30");
    this.settings.blurIntensity = parseFloat(localStorage.getItem("focusBlurIntensity") || "0");
    this.settings.transitionSpeed = parseInt(localStorage.getItem("focusTransitionSpeed") || "3");
    this.settings.focusDelay = parseInt(localStorage.getItem("focusDelay") || "0");
    this.settings.dimPromptBox = localStorage.getItem("dimPromptBox") !== "false";
    this.settings.dimAgents = localStorage.getItem("dimAgents") !== "false";
    this.settings.dimFileInfo = localStorage.getItem("dimFileInfo") !== "false";

    const dimIntensitySlider = document.getElementById("dimIntensity") as HTMLInputElement;
    const dimIntensityValue = document.getElementById("dimIntensityValue");
    if (dimIntensitySlider && dimIntensityValue) {
      dimIntensitySlider.value = String(this.settings.dimIntensity);
      dimIntensityValue.textContent = this.settings.dimIntensity === 0 ? "OFF" : 100 - this.settings.dimIntensity + "%";
    }

    const blurIntensitySlider = document.getElementById("blurIntensity") as HTMLInputElement;
    const blurIntensityValue = document.getElementById("blurIntensityValue");
    if (blurIntensitySlider && blurIntensityValue) {
      blurIntensitySlider.value = String(this.settings.blurIntensity);
      blurIntensityValue.textContent = this.settings.blurIntensity === 0 ? "OFF" : this.settings.blurIntensity + "px";
    }

    const transitionSpeedSlider = document.getElementById("transitionSpeed") as HTMLInputElement;
    const transitionSpeedValue = document.getElementById("transitionSpeedValue");
    if (transitionSpeedSlider && transitionSpeedValue) {
      transitionSpeedSlider.value = String(this.settings.transitionSpeed);
      transitionSpeedValue.textContent = (this.settings.transitionSpeed / 10).toFixed(1) + "s";
    }

    const focusDelaySlider = document.getElementById("focusDelay") as HTMLInputElement;
    const focusDelayValue = document.getElementById("focusDelayValue");
    if (focusDelaySlider && focusDelayValue) {
      focusDelaySlider.value = String(this.settings.focusDelay);
      focusDelayValue.textContent = (this.settings.focusDelay / 10).toFixed(1) + "s";
    }

    const dimPromptBox = document.getElementById("dimPromptBox") as HTMLInputElement;
    if (dimPromptBox) dimPromptBox.checked = this.settings.dimPromptBox;

    const dimAgents = document.getElementById("dimAgents") as HTMLInputElement;
    if (dimAgents) dimAgents.checked = this.settings.dimAgents;

    const dimFileInfo = document.getElementById("dimFileInfo") as HTMLInputElement;
    if (dimFileInfo) dimFileInfo.checked = this.settings.dimFileInfo;
  }

  private setupDimIntensity(): void {
    const dimIntensitySlider = document.getElementById("dimIntensity") as HTMLInputElement;
    const dimIntensityValue = document.getElementById("dimIntensityValue");

    if (dimIntensitySlider && dimIntensityValue) {
      dimIntensitySlider.addEventListener("input", (e) => {
        this.settings.dimIntensity = parseInt((e.target as HTMLInputElement).value);
        dimIntensityValue.textContent = this.settings.dimIntensity === 0 ? "OFF" : 100 - this.settings.dimIntensity + "%";
        this.applyDimIntensity();
        localStorage.setItem("focusDimIntensity", String(this.settings.dimIntensity));
      });
    }
  }

  private applyDimIntensity(): void {
    const opacity = this.settings.dimIntensity === 0 ? 1 : 1 - this.settings.dimIntensity / 100;
    this.root.style.setProperty("--focus-text-opacity-subtle", opacity.toString());
  }

  private applyTransitionSpeed(): void {
    const speed = this.settings.transitionSpeed / 10;
    this.root.style.setProperty("--focus-text-transition-in", `${speed * 0.1}s ease-out`);
    this.root.style.setProperty("--focus-text-transition-out", `${speed}s ease-in`);
  }

  private setupTransitionSpeed(): void {
    const transitionSpeedSlider = document.getElementById("transitionSpeed") as HTMLInputElement;
    const transitionSpeedValue = document.getElementById("transitionSpeedValue");

    if (transitionSpeedSlider && transitionSpeedValue) {
      transitionSpeedSlider.addEventListener("input", (e) => {
        this.settings.transitionSpeed = parseInt((e.target as HTMLInputElement).value);
        transitionSpeedValue.textContent = (this.settings.transitionSpeed / 10).toFixed(1) + "s";
        this.applyTransitionSpeed();
        localStorage.setItem("focusTransitionSpeed", String(this.settings.transitionSpeed));
      });
    }
  }

  private applyFocusDelay(): void {
    const delay = this.settings.focusDelay / 10;
    this.root.style.setProperty("--focus-text-delay-out", `${delay}s`);
    this.root.style.setProperty("--focus-text-delay-in", "0s");
  }

  private setupFocusDelay(): void {
    const focusDelaySlider = document.getElementById("focusDelay") as HTMLInputElement;
    const focusDelayValue = document.getElementById("focusDelayValue");

    if (focusDelaySlider && focusDelayValue) {
      focusDelaySlider.addEventListener("input", (e) => {
        this.settings.focusDelay = parseInt((e.target as HTMLInputElement).value);
        focusDelayValue.textContent = (this.settings.focusDelay / 10).toFixed(1) + "s";
        this.applyFocusDelay();
        localStorage.setItem("focusDelay", String(this.settings.focusDelay));
      });
    }
  }

  private applyLocationSettings(): void {
    document.body.setAttribute("data-dim-prompt-box", String(this.settings.dimPromptBox));
    document.body.setAttribute("data-dim-agents", String(this.settings.dimAgents));
    document.body.setAttribute("data-dim-file-info", String(this.settings.dimFileInfo));
  }

  private setupLocationCheckboxes(): void {
    const checkboxes: Array<{ id: string; key: BooleanSettingKey }> = [
      { id: "dimPromptBox", key: "dimPromptBox" },
      { id: "dimAgents", key: "dimAgents" },
      { id: "dimFileInfo", key: "dimFileInfo" },
    ];

    checkboxes.forEach(({ id, key }) => {
      const checkbox = document.getElementById(id) as HTMLInputElement;
      if (checkbox) {
        checkbox.addEventListener("change", (e) => {
          this.settings[key] = (e.target as HTMLInputElement).checked;
          this.applyLocationSettings();
          localStorage.setItem(key, String((e.target as HTMLInputElement).checked));
        });
      }
    });
  }

  private applyBlurIntensity(): void {
    if (this.settings.blurIntensity === 0) {
      document.body.setAttribute("data-blur-enabled", "false");
      this.root.style.setProperty("--focus-text-blur", "none");
    } else {
      document.body.setAttribute("data-blur-enabled", "true");
      this.root.style.setProperty("--focus-text-blur", `blur(${this.settings.blurIntensity}px)`);
    }
  }

  private setupBlurIntensity(): void {
    const blurIntensitySlider = document.getElementById("blurIntensity") as HTMLInputElement;
    const blurIntensityValue = document.getElementById("blurIntensityValue");

    if (blurIntensitySlider && blurIntensityValue) {
      blurIntensitySlider.addEventListener("input", (e) => {
        this.settings.blurIntensity = parseFloat((e.target as HTMLInputElement).value);
        blurIntensityValue.textContent = this.settings.blurIntensity === 0 ? "OFF" : this.settings.blurIntensity + "px";
        this.applyBlurIntensity();
        localStorage.setItem("focusBlurIntensity", String(this.settings.blurIntensity));
      });
    }
  }
}

export const focusDimSettings = new FocusDimSettings();

window.focusDimSettings = focusDimSettings;
window.FocusDimSettings = FocusDimSettings;

export default focusDimSettings;
