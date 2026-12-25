import { invoke } from "@tauri-apps/api/core";
import { askDialog } from "../core/ask-dialog";

export interface SystemFontsContext {
    showToast?: (message: string, type?: string) => void;
}

interface InstallFontsResult {
    success: boolean;
    installedCount?: number;
    message?: string;
}

interface CheckFontsResult {
    installed: boolean;
    details?: Array<{ name: string }>;
}

export function initializeSystemFontInstallation(ctx: SystemFontsContext): void {
    const installBtn = document.getElementById('installSystemFonts') as HTMLButtonElement | null;
    const reinstallBtn = document.getElementById('reinstallSystemFonts') as HTMLButtonElement | null;
    const statusDiv = document.getElementById('fontInstallStatus');
    const statusIcon = document.getElementById('fontInstallStatusIcon');
    const statusText = document.getElementById('fontInstallStatusText');

    checkFontInstallationStatus(ctx);

    if (installBtn) {
        installBtn.addEventListener('click', async () => {
            installBtn.disabled = true;
            installBtn.textContent = 'Installing...';

            if (statusDiv) statusDiv.style.display = 'block';
            if (statusDiv) delete statusDiv.dataset.tone;
            if (statusIcon) statusIcon.textContent = '⏳';
            if (statusText) statusText.textContent = 'Installing fonts to system...';

            try {
                const result = await invoke<InstallFontsResult>('install_system_fonts');

                if (result.success) {
                    if (statusIcon) statusIcon.textContent = '✅';
                    const count = result.installedCount || 0;
                    if (statusText) statusText.textContent = count > 0
                        ? `Installed ${count} fonts successfully!`
                        : 'All fonts already installed';
                    if (statusDiv) statusDiv.dataset.tone = 'success';

                    installBtn.style.display = 'none';
                    if (reinstallBtn) reinstallBtn.style.display = 'block';

                    if (ctx.showToast) {
                        const message = count > 0
                            ? `✅ Installed ${count} fonts to system!`
                            : '✅ All fonts already installed';
                        ctx.showToast(message, 'success');
                    }
                } else {
                    if (statusIcon) statusIcon.textContent = '❌';
                    if (statusText) statusText.textContent = result.message || 'Installation failed';
                    if (statusDiv) statusDiv.dataset.tone = 'danger';

                    if (ctx.showToast) {
                        ctx.showToast('❌ ' + (result.message || 'Installation failed'), 'error');
                    }
                }
            } catch (error) {
                const errorMessage = error instanceof Error ? error.message : String(error);
                if (statusIcon) statusIcon.textContent = '❌';
                if (statusText) statusText.textContent = 'Error: ' + errorMessage;
                if (statusDiv) statusDiv.dataset.tone = 'danger';
            } finally {
                installBtn.disabled = false;
                installBtn.textContent = 'Install Fonts to System';
            }
        });
    }

    if (reinstallBtn) {
        reinstallBtn.addEventListener('click', async () => {
            const answer = await askDialog<'reinstall' | 'cancel'>({
                title: 'Reinstall System Fonts?',
                message: 'This will reinstall the CodexMono fonts. Any existing installation will be replaced.',
                choices: [
                    { label: 'Cancel', value: 'cancel' },
                    { label: 'Reinstall', value: 'reinstall', tone: 'primary' },
                ],
                dismiss: 'cancel',
                initial: 'reinstall',
            });
            if (answer !== 'reinstall') return;

            reinstallBtn.disabled = true;
            reinstallBtn.textContent = 'Reinstalling...';

            if (statusDiv) statusDiv.style.display = 'block';
            if (statusDiv) delete statusDiv.dataset.tone;
            if (statusIcon) statusIcon.textContent = '⏳';
            if (statusText) statusText.textContent = 'Reinstalling fonts...';

            try {
                const result = await invoke<InstallFontsResult>('reinstall_system_fonts');

                if (result.success) {
                    if (statusIcon) statusIcon.textContent = '✅';
                    const count = result.installedCount || 0;
                    if (statusText) statusText.textContent = `Reinstalled ${count} fonts successfully!`;
                    if (statusDiv) statusDiv.dataset.tone = 'success';

                    reinstallBtn.style.display = 'block';
                    if (installBtn) installBtn.style.display = 'none';

                    if (ctx.showToast) {
                        ctx.showToast(`✅ Reinstalled ${count} fonts to system!`, 'success');
                    }
                } else {
                    if (statusIcon) statusIcon.textContent = '❌';
                    if (statusText) statusText.textContent = result.message || 'Reinstall failed';
                    if (statusDiv) statusDiv.dataset.tone = 'danger';
                }
            } catch (error) {
                const errorMessage = error instanceof Error ? error.message : String(error);
                if (statusIcon) statusIcon.textContent = '❌';
                if (statusText) statusText.textContent = 'Error: ' + errorMessage;
                if (statusDiv) statusDiv.dataset.tone = 'danger';
            } finally {
                reinstallBtn.disabled = false;
                reinstallBtn.textContent = 'Reinstall System Fonts';
            }
        });
    }
}

export async function checkFontInstallationStatus(ctx: SystemFontsContext): Promise<void> {
    const installBtn = document.getElementById('installSystemFonts');
    const reinstallBtn = document.getElementById('reinstallSystemFonts');
    const statusDiv = document.getElementById('fontInstallStatus');
    const statusIcon = document.getElementById('fontInstallStatusIcon');
    const statusText = document.getElementById('fontInstallStatusText');

    try {
        const result = await invoke<CheckFontsResult>('check_system_fonts');

        if (result.installed) {
            if (statusDiv) statusDiv.style.display = 'block';
            if (statusIcon) statusIcon.textContent = '✅';
            if (statusText) statusText.textContent = 'CodexMono fonts are installed in your system';
            if (statusDiv) statusDiv.dataset.tone = 'success';

            if (installBtn) installBtn.style.display = 'none';
            if (reinstallBtn) reinstallBtn.style.display = 'block';

            if (result.details && statusText) {
                const installedList = result.details.map((f: { name: string }) => f.name).join(', ');
                statusText.textContent += ` (${installedList})`;
            }
        } else {
            if (statusDiv) statusDiv.style.display = 'block';
            if (statusDiv) delete statusDiv.dataset.tone;
            if (statusIcon) statusIcon.textContent = 'ℹ️';
            if (statusText) statusText.textContent = 'CodexMono fonts are not installed in your system';

            if (installBtn) installBtn.style.display = 'block';
            if (reinstallBtn) reinstallBtn.style.display = 'none';
        }
    } catch (error) {
        if (statusDiv) statusDiv.style.display = 'none';
    }
}
