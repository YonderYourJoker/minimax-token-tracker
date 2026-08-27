/**
 * extension/options.js
 *
 * Standalone settings page (opened from chrome://extensions → 右键「选项」).
 * The form is shared with the popup via lib/settings-form.js.
 */
document.addEventListener('DOMContentLoaded', () => {
  window.MmxSettingsForm.mount(document.querySelector('.container'))
})
