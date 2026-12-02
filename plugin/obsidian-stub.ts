// Runtime stub for the types-only 'obsidian' package, used in tests.
export class Plugin {
  app: any;
  constructor(app?: any, _manifest?: any) { this.app = app; }
  addCommand(_c: any) {}
  addSettingTab(_t: any) {}
  async loadData() { return null; }
  async saveData(_d: any) {}
}
export class PluginSettingTab {
  constructor(public app: any, public plugin: any) {}
  containerEl: any = { empty() {}, createEl() { return { addEventListener() {} }; } };
  display() {}
}
export class Modal {
  constructor(public app: any) {}
  contentEl: any = { empty() {}, createEl() { return { setText() {}, appendText() {}, createEl() { return {}; } }; }, createEl2() {} };
  open() {}
  close() {}
  onOpen() {}
  onClose() {}
}
export class Setting {
  constructor(public containerEl: any) {}
  setName() { return this; }
  setDesc() { return this; }
  addText(cb: any) { cb({ setPlaceholder() { return this; }, setValue() { return this; }, onChange() { return this; } }); return this; }
}
export class Notice { constructor(_msg: string) {} }
export class App {}
