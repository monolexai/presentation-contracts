interface TestResults {
  json: boolean;
  css: boolean;
  html: boolean;
  javascript: boolean;
  typescript: boolean;
  editor?: boolean;
}

export class MonacoWorkerManager {
  workersEnabled: boolean;

  constructor() {
    this.workersEnabled = localStorage.getItem("monacoWorkersEnabled") !== "false";
  }

  enable(): boolean {
    localStorage.setItem("monacoWorkersEnabled", "true");
    this.workersEnabled = true;


    return true;
  }

  disable(): boolean {
    localStorage.setItem("monacoWorkersEnabled", "false");
    this.workersEnabled = false;


    return false;
  }

  toggle(): boolean {
    if (this.workersEnabled) {
      return this.disable();
    } else {
      return this.enable();
    }
  }

  status(): boolean {

    if (this.workersEnabled) {
    } else {
    }

    return this.workersEnabled;
  }

  async test(): Promise<TestResults> {

    const originalState = this.workersEnabled;
    this.enable();

    const testResults: TestResults = {
      json: false,
      css: false,
      html: false,
      javascript: false,
      typescript: false,
    };

    try {
      const response = await fetch("/lib/monaco-editor/vs/base/worker/workerMain.js");
      const workerAvailable = response.ok;

      testResults.json = workerAvailable;
      testResults.css = workerAvailable;
      testResults.html = workerAvailable;
      testResults.javascript = workerAvailable;
      testResults.typescript = workerAvailable;
      testResults.editor = workerAvailable;
    } catch {
      testResults.json = false;
      testResults.css = false;
      testResults.html = false;
      testResults.javascript = false;
      testResults.typescript = false;
      testResults.editor = false;
    }

    if (!originalState) {
      this.disable();
    }

    for (const [lang, result] of Object.entries(testResults)) {
    }

    const allPassed = Object.values(testResults).every((r) => r);
    if (allPassed) {
    } else {
    }

    return testResults;
  }
}

export const monacoWorkerManager = new MonacoWorkerManager();

window.MonacoWorkerManager = monacoWorkerManager;

window.monacoWorkers = {
  enable: () => monacoWorkerManager.enable(),
  disable: () => monacoWorkerManager.disable(),
  toggle: () => monacoWorkerManager.toggle(),
  status: () => monacoWorkerManager.status(),
  test: () => monacoWorkerManager.test(),
};

export default monacoWorkerManager;
