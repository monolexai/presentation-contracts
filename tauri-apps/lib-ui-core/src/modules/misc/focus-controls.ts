export class FocusControls {
  private isInitialized = false;
  static instance: FocusControls | null = null;

  generateHTML(): string {
    return `
      <div class="subtab-container">
        ${this.generateFocusDimSection()}
      </div>
    `;
  }

  generateFocusDimSection(): string {
    return `
      <div class="settings-section">
        <h3 class="settings-section__title">Focus Dim Effects</h3>
        <p class="settings-section__description">Control opacity and blur when windows lose focus.</p>

        <div class="settings-row">
          <label class="settings-label">Apply to</label>
          <div class="checkbox-box">
            <label class="checkbox-label">
              <input type="checkbox" id="dimPromptBox" checked>
              Prompt Box
            </label>
            <label class="checkbox-label">
              <input type="checkbox" id="dimAgents" checked>
              Agents
            </label>
            <label class="checkbox-label">
              <input type="checkbox" id="dimFileInfo" checked>
              File Info
            </label>
          </div>
        </div>

        <div class="settings-row">
          <label class="settings-label">Dim Intensity</label>
          <div class="slider-row">
            <input type="range" id="dimIntensity" min="0" max="100" step="10" value="30">
            <span id="dimIntensityValue">70%</span>
          </div>
        </div>

        <div class="settings-row">
          <label class="settings-label">Blur</label>
          <div class="slider-row">
            <input type="range" id="blurIntensity" min="0" max="20" step="1" value="0">
            <span id="blurIntensityValue">OFF</span>
          </div>
        </div>

        <div class="settings-row">
          <label class="settings-label">Transition</label>
          <div class="slider-row">
            <input type="range" id="transitionSpeed" min="0" max="100" step="1" value="3">
            <span id="transitionSpeedValue">0.3s</span>
          </div>
        </div>

        <div class="settings-row">
          <label class="settings-label">Delay</label>
          <div class="slider-row">
            <input type="range" id="focusDelay" min="0" max="100" step="1" value="0">
            <span id="focusDelayValue">0s</span>
          </div>
        </div>

        <button id="saveFocusDimSettings" class="btn" style="margin-top: 8px;">Apply Focus Settings</button>
      </div>
    `;
  }

  async init(): Promise<void> {
    const focusContent = document.getElementById('setting-focus-content');
    if (!focusContent) {
      return;
    }

    if (focusContent.querySelector('#saveFocusDimSettings')) {
      return;
    }
    this.isInitialized = true;

    focusContent.innerHTML = this.generateHTML();

    if (window.focusDimSettings) {
      window.focusDimSettings.init();
    }

    this.initializeFocusDimControls();

    const saveFocusDimBtn = document.getElementById('saveFocusDimSettings');
    if (saveFocusDimBtn) {
      saveFocusDimBtn.addEventListener('click', () => {
        const currentDimIntensity = (document.getElementById('dimIntensity') as HTMLInputElement)?.value || '30';
        const currentBlurIntensity = (document.getElementById('blurIntensity') as HTMLInputElement)?.value || '0';
        const currentTransitionSpeed = (document.getElementById('transitionSpeed') as HTMLInputElement)?.value || '3';
        const currentFocusDelay = (document.getElementById('focusDelay') as HTMLInputElement)?.value || '0';

        const currentDimPromptBox = (document.getElementById('dimPromptBox') as HTMLInputElement)?.checked || false;
        const currentDimAgents = (document.getElementById('dimAgents') as HTMLInputElement)?.checked || false;
        const currentDimFileInfo = (document.getElementById('dimFileInfo') as HTMLInputElement)?.checked || false;

        localStorage.setItem('focusDimIntensity', currentDimIntensity);
        localStorage.setItem('focusBlurIntensity', currentBlurIntensity);
        localStorage.setItem('focusTransitionSpeed', currentTransitionSpeed);
        localStorage.setItem('focusDelay', currentFocusDelay);
        localStorage.setItem('dimPromptBox', String(currentDimPromptBox));
        localStorage.setItem('dimAgents', String(currentDimAgents));
        localStorage.setItem('dimFileInfo', String(currentDimFileInfo));

        this.showButtonFeedback(saveFocusDimBtn);
      });
    }
  }

  private showButtonFeedback(btn: HTMLElement): void {
    const originalText = btn.textContent;
    btn.textContent = 'Saved!';
    btn.classList.add('btn-success');

    setTimeout(() => {
      btn.textContent = originalText;
      btn.classList.remove('btn-success');
    }, 2000);
  }

  initializeFocusDimControls(): void {
    const savedDimIntensity = localStorage.getItem('focusDimIntensity') || '30';
    const savedBlurIntensity = localStorage.getItem('focusBlurIntensity') || '0';
    const savedTransitionSpeed = localStorage.getItem('focusTransitionSpeed') || '3';
    const savedFocusDelay = localStorage.getItem('focusDelay') || '0';

    const savedDimPromptBox = localStorage.getItem('dimPromptBox') !== 'false';
    const savedDimAgents = localStorage.getItem('dimAgents') !== 'false';
    const savedDimFileInfo = localStorage.getItem('dimFileInfo') !== 'false';

    const dimIntensity = document.getElementById('dimIntensity') as HTMLInputElement;
    const dimIntensityValue = document.getElementById('dimIntensityValue');
    if (dimIntensity && dimIntensityValue) {
      dimIntensity.value = savedDimIntensity;
      dimIntensityValue.textContent = `${100 - parseInt(savedDimIntensity)}%`;

      dimIntensity.addEventListener('input', () => {
        const value = parseInt(dimIntensity.value);
        dimIntensityValue.textContent = `${100 - value}%`;
      });
    }

    const blurIntensity = document.getElementById('blurIntensity') as HTMLInputElement;
    const blurIntensityValue = document.getElementById('blurIntensityValue');
    if (blurIntensity && blurIntensityValue) {
      blurIntensity.value = savedBlurIntensity;
      const blurVal = parseInt(savedBlurIntensity);
      blurIntensityValue.textContent = blurVal === 0 ? 'OFF' : `${blurVal}px`;

      blurIntensity.addEventListener('input', () => {
        const value = parseInt(blurIntensity.value);
        blurIntensityValue.textContent = value === 0 ? 'OFF' : `${value}px`;
      });
    }

    const transitionSpeed = document.getElementById('transitionSpeed') as HTMLInputElement;
    const transitionSpeedValue = document.getElementById('transitionSpeedValue');
    if (transitionSpeed && transitionSpeedValue) {
      transitionSpeed.value = savedTransitionSpeed;
      transitionSpeedValue.textContent = `${(parseInt(savedTransitionSpeed) / 10).toFixed(1)}s`;

      transitionSpeed.addEventListener('input', () => {
        const value = parseInt(transitionSpeed.value);
        transitionSpeedValue.textContent = `${(value / 10).toFixed(1)}s`;
      });
    }

    const focusDelay = document.getElementById('focusDelay') as HTMLInputElement;
    const focusDelayValue = document.getElementById('focusDelayValue');
    if (focusDelay && focusDelayValue) {
      focusDelay.value = savedFocusDelay;
      focusDelayValue.textContent = `${(parseInt(savedFocusDelay) / 10).toFixed(1)}s`;

      focusDelay.addEventListener('input', () => {
        const value = parseInt(focusDelay.value);
        focusDelayValue.textContent = `${(value / 10).toFixed(1)}s`;
      });
    }

    const dimPromptBox = document.getElementById('dimPromptBox') as HTMLInputElement;
    if (dimPromptBox) dimPromptBox.checked = savedDimPromptBox;

    const dimAgents = document.getElementById('dimAgents') as HTMLInputElement;
    if (dimAgents) dimAgents.checked = savedDimAgents;

    const dimFileInfo = document.getElementById('dimFileInfo') as HTMLInputElement;
    if (dimFileInfo) dimFileInfo.checked = savedDimFileInfo;
  }
}

window.FocusControls = FocusControls;
