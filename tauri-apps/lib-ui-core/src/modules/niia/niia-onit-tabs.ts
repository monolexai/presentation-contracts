interface ParsedActivity {
    id?: string;
    timestamp: string;
    operation: string;
    target?: string;
}

export function updateOnItTimezoneDisplay(): void {
    const display = document.getElementById('onit-timezone-display');

    const timezone = parseInt(localStorage.getItem('onitTimezone') ?? String(-Math.round(new Date().getTimezoneOffset() / 60)));
    const sign = timezone >= 0 ? '+' : '';
    const text = `UTC${sign}${timezone}`;

    if (display) display.textContent = text;
}

export function initializeOnItTabs(): void {


    updateOnItTimezoneDisplay();

    const initOnItNow = () => {

        const onitNowRadio = document.getElementById('onit-subtab-now');
        if (onitNowRadio && !onitNowRadio.hasAttribute('data-initialized')) {
            onitNowRadio.setAttribute('data-initialized', 'true');

            onitNowRadio.addEventListener('change', () => {
            });

            if (window.onitEvents) {
                window.onitEvents.on('activities-parsed-added', (data: unknown) => {
                    const logElement = document.getElementById('onit-now-log');
                    const customEvent = data as CustomEvent;
                    if (!logElement || !customEvent.detail || !customEvent.detail.activities) return;

                    const fragment = document.createDocumentFragment();
                    customEvent.detail.activities.forEach((activity: ParsedActivity) => {
                        const div = document.createElement('div');
                        div.className = 'onit-activity-item';
                        div.setAttribute('data-activity-id', activity.id || '');

                        const date = new Date(activity.timestamp + 'Z');
                        const timeStr = date.toLocaleTimeString('en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                            hour12: false
                        });

                        const operation = activity.operation || '';
                        const target = activity.target || '';

                        const line = document.createElement('div');
                        line.className = 'niia-onit-activity-line';
                        const operationLabel = document.createElement('span');
                        operationLabel.className = 'niia-onit-activity-operation';
                        operationLabel.textContent = operation;
                        line.appendChild(operationLabel);
                        if (target) {
                            line.append(' ');
                            const targetLabel = document.createElement('span');
                            targetLabel.className = 'niia-onit-activity-target';
                            targetLabel.textContent = target;
                            line.appendChild(targetLabel);
                        }
                        const time = document.createElement('div');
                        time.className = 'niia-onit-activity-time';
                        time.textContent = timeStr;
                        div.append(line, time);

                        fragment.appendChild(div);
                    });

                    logElement.insertBefore(fragment, logElement.firstChild);

                    const allItems = logElement.querySelectorAll('[data-activity-id]');
                    if (allItems.length > 100) {
                        for (let i = 100; i < allItems.length; i++) {
                            allItems[i].remove();
                        }
                    }
                });
            }
        }
    };

    const initOnItRaw = () => {
        const onitRawRadio = document.getElementById('onit-subtab-raw');
        if (onitRawRadio && !onitRawRadio.hasAttribute('data-initialized')) {
            onitRawRadio.setAttribute('data-initialized', 'true');

            onitRawRadio.addEventListener('change', async () => {
                if (!(onitRawRadio as HTMLInputElement).checked) return;

                const logElement = document.getElementById('onit-raw-log');
                if (!logElement) return;

                logElement.innerHTML = '<div class="niia-onit-raw-empty">Raw activities tab deprecated. Use OnIt Now tab for activity log.</div>';
            });

        }
    };

    setTimeout(() => {
        initOnItNow();
        initOnItRaw();

        const nowRadio = document.getElementById('onit-subtab-now') as HTMLInputElement | null;
        if (nowRadio && nowRadio.checked) {
            nowRadio.dispatchEvent(new Event('change'));
        }
    }, 1000);

}
