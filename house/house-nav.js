/* house-nav v3 BEGIN — canonical copy lives in purdy-cards/house/house-nav.js.
 * Every house app pastes this block verbatim; edit it there and re-sync
 * (node house/sync.mjs <app file>...). purdy-cards carries it in its bundle.
 *
 * One way around the house. Three pieces, drawn the same in every app and on
 * the dashboard, each in the app's own colours:
 *
 *   PurdyHouse.bar({ root, app, tabs, current, onTab, onHA, hass, ... })
 *       phone: a bar along the bottom, Home on the left (back to the page you
 *       left, at the spot you left it), the app's own tabs, Apps on the right.
 *       wide: a rail down the left, Home, the app's tabs, the other apps,
 *       Home Assistant. Returns { update(o), remove() }.
 *   PurdyHouse.tray({ hass, onHA })   the app drawer on its own.
 *   PurdyHouse.tile(app, fact)        one icon card, for the dashboard's tray.
 *
 * The bar publishes what it covers as --house-l and --house-b on :root, so an
 * app pads its page with them and never restates a size.
 *
 * The list of apps comes from the dashboard, which writes it to localStorage
 * ("purdy-house-nav"); every app is same-origin, so panels and ingress frames
 * both read it. Nothing published yet: Apps opens HA's own menu instead, so
 * the button can never strand anyone.
 */
(function () {
  "use strict";
  var W = typeof window !== "undefined" ? window : null;
  if (!W || (W.PurdyHouse && W.PurdyHouse.v >= 3)) return;
  var KEY = "purdy-house-nav";
  var FRESH_MS = 15 * 60 * 1000;
  var WIDE = 760, DESK = 1100;
  var ICONS = {"mdi:home-variant-outline":"M9,13H15V19H18V10L12,5.5L6,10V19H9V13M4,21V9L12,3L20,9V21H4Z","mdi:weather-night":"M17.75,4.09L15.22,6.03L16.13,9.09L13.5,7.28L10.87,9.09L11.78,6.03L9.25,4.09L12.44,4L13.5,1L14.56,4L17.75,4.09M21.25,11L19.61,12.25L20.2,14.23L18.5,13.06L16.8,14.23L17.39,12.25L15.75,11L17.81,10.95L18.5,9L19.19,10.95L21.25,11M18.97,15.95C19.8,15.87 20.69,17.05 20.16,17.8C19.84,18.25 19.5,18.67 19.08,19.07C15.17,23 8.84,23 4.94,19.07C1.03,15.17 1.03,8.83 4.94,4.93C5.34,4.53 5.76,4.17 6.21,3.85C6.96,3.32 8.14,4.21 8.06,5.04C7.79,7.9 8.75,10.87 10.95,13.06C13.14,15.26 16.1,16.22 18.97,15.95M17.33,17.97C14.5,17.81 11.7,16.64 9.53,14.5C7.36,12.31 6.2,9.5 6.04,6.68C3.23,9.82 3.34,14.64 6.35,17.66C9.37,20.67 14.19,20.78 17.33,17.97Z","mdi:thermostat":"M16.95,16.95L14.83,14.83C15.55,14.1 16,13.1 16,12C16,11.26 15.79,10.57 15.43,10L17.6,7.81C18.5,9 19,10.43 19,12C19,13.93 18.22,15.68 16.95,16.95M12,5C13.57,5 15,5.5 16.19,6.4L14,8.56C13.43,8.21 12.74,8 12,8A4,4 0 0,0 8,12C8,13.1 8.45,14.1 9.17,14.83L7.05,16.95C5.78,15.68 5,13.93 5,12A7,7 0 0,1 12,5M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12C22,6.47 17.5,2 12,2Z","mdi:play-box-outline":"M19,19H5V5H19M19,3H5A2,2 0 0,0 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5C21,3.89 20.1,3 19,3M10,8V16L15,12L10,8Z","mdi:view-grid-outline":"M3 11H11V3H3M5 5H9V9H5M13 21H21V13H13M15 15H19V19H15M3 21H11V13H3M5 15H9V19H5M13 3V11H21V3M19 9H15V5H19Z","mdi:chef-hat":"M12.5,1.5C10.73,1.5 9.17,2.67 8.67,4.37C8.14,4.13 7.58,4 7,4A4,4 0 0,0 3,8C3,9.82 4.24,11.41 6,11.87V19H19V11.87C20.76,11.41 22,9.82 22,8A4,4 0 0,0 18,4C17.42,4 16.86,4.13 16.33,4.37C15.83,2.67 14.27,1.5 12.5,1.5M12,10.5H13V17.5H12V10.5M9,12.5H10V17.5H9V12.5M15,12.5H16V17.5H15V12.5M6,20V21A1,1 0 0,0 7,22H18A1,1 0 0,0 19,21V20H6Z","mdi:car-wrench":"M20.96 16.45C20.97 16.3 21 16.15 21 16V16.5L20.96 16.45M11 16C11 16.71 11.15 17.39 11.42 18H6V19C6 19.55 5.55 20 5 20H4C3.45 20 3 19.55 3 19V11L5.08 5C5.28 4.42 5.84 4 6.5 4H17.5C18.16 4 18.72 4.42 18.92 5L21 11V16C21 13.24 18.76 11 16 11S11 13.24 11 16M8 13.5C8 12.67 7.33 12 6.5 12S5 12.67 5 13.5 5.67 15 6.5 15 8 14.33 8 13.5M19 10L17.5 5.5H6.5L5 10H19M22.87 21.19L18.76 17.08C19.17 16.04 18.94 14.82 18.08 13.97C17.18 13.06 15.83 12.88 14.74 13.38L16.68 15.32L15.33 16.68L13.34 14.73C12.8 15.82 13.05 17.17 13.93 18.08C14.79 18.94 16 19.16 17.05 18.76L21.16 22.86C21.34 23.05 21.61 23.05 21.79 22.86L22.83 21.83C23.05 21.65 23.05 21.33 22.87 21.19Z","mdi:account-voice":"M9,5A4,4 0 0,1 13,9A4,4 0 0,1 9,13A4,4 0 0,1 5,9A4,4 0 0,1 9,5M9,15C11.67,15 17,16.34 17,19V21H1V19C1,16.34 6.33,15 9,15M16.76,5.36C18.78,7.56 18.78,10.61 16.76,12.63L15.08,10.94C15.92,9.76 15.92,8.23 15.08,7.05L16.76,5.36M20.07,2C24,6.05 23.97,12.11 20.07,16L18.44,14.37C21.21,11.19 21.21,6.65 18.44,3.63L20.07,2Z","mdi:bell-ring-outline":"M10,21H14A2,2 0 0,1 12,23A2,2 0 0,1 10,21M21,19V20H3V19L5,17V11C5,7.9 7.03,5.17 10,4.29C10,4.19 10,4.1 10,4A2,2 0 0,1 12,2A2,2 0 0,1 14,4C14,4.1 14,4.19 14,4.29C16.97,5.17 19,7.9 19,11V17L21,19M17,11A5,5 0 0,0 12,6A5,5 0 0,0 7,11V18H17V11M19.75,3.19L18.33,4.61C20.04,6.3 21,8.6 21,11H23C23,8.07 21.84,5.25 19.75,3.19M1,11H3C3,8.6 3.96,6.3 5.67,4.61L4.25,3.19C2.16,5.25 1,8.07 1,11Z","mdi:home-assistant":"M21.8,13H20V21H13V17.67L15.79,14.88L16.5,15C17.66,15 18.6,14.06 18.6,12.9C18.6,11.74 17.66,10.8 16.5,10.8A2.1,2.1 0 0,0 14.4,12.9L14.5,13.61L13,15.13V9.65C13.66,9.29 14.1,8.6 14.1,7.8A2.1,2.1 0 0,0 12,5.7A2.1,2.1 0 0,0 9.9,7.8C9.9,8.6 10.34,9.29 11,9.65V15.13L9.5,13.61L9.6,12.9A2.1,2.1 0 0,0 7.5,10.8A2.1,2.1 0 0,0 5.4,12.9A2.1,2.1 0 0,0 7.5,15L8.21,14.88L11,17.67V21H4V13H2.25C1.83,13 1.42,13 1.42,12.79C1.43,12.57 1.85,12.15 2.28,11.72L11,3C11.33,2.67 11.67,2.33 12,2.33C12.33,2.33 12.67,2.67 13,3L17,7V6H19V9L21.78,11.78C22.18,12.18 22.59,12.59 22.6,12.8C22.6,13 22.2,13 21.8,13M7.5,12A0.9,0.9 0 0,1 8.4,12.9A0.9,0.9 0 0,1 7.5,13.8A0.9,0.9 0 0,1 6.6,12.9A0.9,0.9 0 0,1 7.5,12M16.5,12C17,12 17.4,12.4 17.4,12.9C17.4,13.4 17,13.8 16.5,13.8A0.9,0.9 0 0,1 15.6,12.9A0.9,0.9 0 0,1 16.5,12M12,6.9C12.5,6.9 12.9,7.3 12.9,7.8C12.9,8.3 12.5,8.7 12,8.7C11.5,8.7 11.1,8.3 11.1,7.8C11.1,7.3 11.5,6.9 12,6.9Z","mdi:application-outline":"M21 2H3C1.9 2 1 2.9 1 4V20C1 21.1 1.9 22 3 22H21C22.1 22 23 21.1 23 20V4C23 2.9 22.1 2 21 2M21 20H3V6H21V20Z","mdi:close":"M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z","mdi:weather-partly-cloudy":"M12.74,5.47C15.1,6.5 16.35,9.03 15.92,11.46C17.19,12.56 18,14.19 18,16V16.17C18.31,16.06 18.65,16 19,16A3,3 0 0,1 22,19A3,3 0 0,1 19,22H6A4,4 0 0,1 2,18A4,4 0 0,1 6,14H6.27C5,12.45 4.6,10.24 5.5,8.26C6.72,5.5 9.97,4.24 12.74,5.47M11.93,7.3C10.16,6.5 8.09,7.31 7.31,9.07C6.85,10.09 6.93,11.22 7.41,12.13C8.5,10.83 10.16,10 12,10C12.7,10 13.38,10.12 14,10.34C13.94,9.06 13.18,7.86 11.93,7.3M13.55,3.64C13,3.4 12.45,3.23 11.88,3.12L14.37,1.82L15.27,4.71C14.76,4.29 14.19,3.93 13.55,3.64M6.09,4.44C5.6,4.79 5.17,5.19 4.8,5.63L4.91,2.82L7.87,3.5C7.25,3.71 6.65,4.03 6.09,4.44M18,9.71C17.91,9.12 17.78,8.55 17.59,8L19.97,9.5L17.92,11.73C18.03,11.08 18.05,10.4 18,9.71M3.04,11.3C3.11,11.9 3.24,12.47 3.43,13L1.06,11.5L3.1,9.28C3,9.93 2.97,10.61 3.04,11.3M19,18H16V16A4,4 0 0,0 12,12A4,4 0 0,0 8,16H6A2,2 0 0,0 4,18A2,2 0 0,0 6,20H19A1,1 0 0,0 20,19A1,1 0 0,0 19,18Z","mdi:calendar-month-outline":"M7 11H9V13H7V11M21 5V19C21 20.11 20.11 21 19 21H5C3.89 21 3 20.1 3 19V5C3 3.9 3.9 3 5 3H6V1H8V3H16V1H18V3H19C20.11 3 21 3.9 21 5M5 7H19V5H5V7M19 19V9H5V19H19M15 13V11H17V13H15M11 13V11H13V13H11M7 15H9V17H7V15M15 17V15H17V17H15M11 17V15H13V17H11Z","mdi:calendar-week":"M6 1H8V3H16V1H18V3H19C20.11 3 21 3.9 21 5V19C21 20.11 20.11 21 19 21H5C3.89 21 3 20.1 3 19V5C3 3.89 3.89 3 5 3H6V1M5 8V19H19V8H5M7 10H17V12H7V10Z","mdi:silverware-fork-knife":"M11,9H9V2H7V9H5V2H3V9C3,11.12 4.66,12.84 6.75,12.97V22H9.25V12.97C11.34,12.84 13,11.12 13,9V2H11V9M16,6V14H18.5V22H21V2C18.24,2 16,4.24 16,6Z","mdi:book-open-variant":"M12 21.5C10.65 20.65 8.2 20 6.5 20C4.85 20 3.15 20.3 1.75 21.05C1.65 21.1 1.6 21.1 1.5 21.1C1.25 21.1 1 20.85 1 20.6V6C1.6 5.55 2.25 5.25 3 5C4.11 4.65 5.33 4.5 6.5 4.5C8.45 4.5 10.55 4.9 12 6C13.45 4.9 15.55 4.5 17.5 4.5C18.67 4.5 19.89 4.65 21 5C21.75 5.25 22.4 5.55 23 6V20.6C23 20.85 22.75 21.1 22.5 21.1C22.4 21.1 22.35 21.1 22.25 21.05C20.85 20.3 19.15 20 17.5 20C15.8 20 13.35 20.65 12 21.5M12 8V19.5C13.35 18.65 15.8 18 17.5 18C18.7 18 19.9 18.15 21 18.5V7C19.9 6.65 18.7 6.5 17.5 6.5C15.8 6.5 13.35 7.15 12 8M13 11.5C14.11 10.82 15.6 10.5 17.5 10.5C18.41 10.5 19.26 10.59 20 10.78V9.23C19.13 9.08 18.29 9 17.5 9C15.73 9 14.23 9.28 13 9.84V11.5M17.5 11.67C15.79 11.67 14.29 11.93 13 12.46V14.15C14.11 13.5 15.6 13.16 17.5 13.16C18.54 13.16 19.38 13.24 20 13.4V11.9C19.13 11.74 18.29 11.67 17.5 11.67M20 14.57C19.13 14.41 18.29 14.33 17.5 14.33C15.67 14.33 14.17 14.6 13 15.13V16.82C14.11 16.16 15.6 15.83 17.5 15.83C18.54 15.83 19.38 15.91 20 16.07V14.57Z","mdi:cart-outline":"M17,18A2,2 0 0,1 19,20A2,2 0 0,1 17,22C15.89,22 15,21.1 15,20C15,18.89 15.89,18 17,18M1,2H4.27L5.21,4H20A1,1 0 0,1 21,5C21,5.17 20.95,5.34 20.88,5.5L17.3,11.97C16.96,12.58 16.3,13 15.55,13H8.1L7.2,14.63L7.17,14.75A0.25,0.25 0 0,0 7.42,15H19V17H7C5.89,17 5,16.1 5,15C5,14.65 5.09,14.32 5.24,14.04L6.6,11.59L3,4H1V2M7,18A2,2 0 0,1 9,20A2,2 0 0,1 7,22C5.89,22 5,21.1 5,20C5,18.89 5.89,18 7,18M16,11L18.78,6H6.14L8.5,11H16Z","mdi:calendar-blank-outline":"M19 3H18V1H16V3H8V1H6V3H5C3.89 3 3 3.9 3 5V19C3 20.11 3.9 21 5 21H19C20.11 21 21 20.11 21 19V5C21 3.9 20.11 3 19 3M19 19H5V9H19V19M19 7H5V5H19V7Z","mdi:history":"M13.5,8H12V13L16.28,15.54L17,14.33L13.5,12.25V8M13,3A9,9 0 0,0 4,12H1L4.96,16.03L9,12H6A7,7 0 0,1 13,5A7,7 0 0,1 20,12A7,7 0 0,1 13,19C11.07,19 9.32,18.21 8.06,16.94L6.64,18.36C8.27,20 10.5,21 13,21A9,9 0 0,0 22,12A9,9 0 0,0 13,3","mdi:cog-outline":"M12,8A4,4 0 0,1 16,12A4,4 0 0,1 12,16A4,4 0 0,1 8,12A4,4 0 0,1 12,8M12,10A2,2 0 0,0 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12A2,2 0 0,0 12,10M10,22C9.75,22 9.54,21.82 9.5,21.58L9.13,18.93C8.5,18.68 7.96,18.34 7.44,17.94L4.95,18.95C4.73,19.03 4.46,18.95 4.34,18.73L2.34,15.27C2.21,15.05 2.27,14.78 2.46,14.63L4.57,12.97L4.5,12L4.57,11L2.46,9.37C2.27,9.22 2.21,8.95 2.34,8.73L4.34,5.27C4.46,5.05 4.73,4.96 4.95,5.05L7.44,6.05C7.96,5.66 8.5,5.32 9.13,5.07L9.5,2.42C9.54,2.18 9.75,2 10,2H14C14.25,2 14.46,2.18 14.5,2.42L14.87,5.07C15.5,5.32 16.04,5.66 16.56,6.05L19.05,5.05C19.27,4.96 19.54,5.05 19.66,5.27L21.66,8.73C21.79,8.95 21.73,9.22 21.54,9.37L19.43,11L19.5,12L19.43,13L21.54,14.63C21.73,14.78 21.79,15.05 21.66,15.27L19.66,18.73C19.54,18.95 19.27,19.04 19.05,18.95L16.56,17.95C16.04,18.34 15.5,18.68 14.87,18.93L14.5,21.58C14.46,21.82 14.25,22 14,22H10M11.25,4L10.88,6.61C9.68,6.86 8.62,7.5 7.85,8.39L5.44,7.35L4.69,8.65L6.8,10.2C6.4,11.37 6.4,12.64 6.8,13.8L4.68,15.36L5.43,16.66L7.86,15.62C8.63,16.5 9.68,17.14 10.87,17.38L11.24,20H12.76L13.13,17.39C14.32,17.14 15.37,16.5 16.14,15.62L18.57,16.66L19.32,15.36L17.2,13.81C17.6,12.64 17.6,11.37 17.2,10.2L19.31,8.65L18.56,7.35L16.15,8.39C15.38,7.5 14.32,6.86 13.12,6.62L12.75,4H11.25Z","mdi:car-pickup":"M16,6H10.5V10H1V15H3A3,3 0 0,0 6,18A3,3 0 0,0 9,15H15A3,3 0 0,0 18,18A3,3 0 0,0 21,15H23V12C23,10.89 22.11,10 21,10H19L16,6M12,7.5H15.5L17.46,10H12V7.5M6,13.5A1.5,1.5 0 0,1 7.5,15A1.5,1.5 0 0,1 6,16.5A1.5,1.5 0 0,1 4.5,15A1.5,1.5 0 0,1 6,13.5M18,13.5A1.5,1.5 0 0,1 19.5,15A1.5,1.5 0 0,1 18,16.5A1.5,1.5 0 0,1 16.5,15A1.5,1.5 0 0,1 18,13.5Z","mdi:car-side":"M16,6L19,10H21C22.11,10 23,10.89 23,12V15H21A3,3 0 0,1 18,18A3,3 0 0,1 15,15H9A3,3 0 0,1 6,18A3,3 0 0,1 3,15H1V12C1,10.89 1.89,10 3,10L6,6H16M10.5,7.5H6.75L4.86,10H10.5V7.5M12,7.5V10H17.14L15.25,7.5H12M6,13.5A1.5,1.5 0 0,0 4.5,15A1.5,1.5 0 0,0 6,16.5A1.5,1.5 0 0,0 7.5,15A1.5,1.5 0 0,0 6,13.5M18,13.5A1.5,1.5 0 0,0 16.5,15A1.5,1.5 0 0,0 18,16.5A1.5,1.5 0 0,0 19.5,15A1.5,1.5 0 0,0 18,13.5Z","mdi:plus":"M19,13H13V19H11V13H5V11H11V5H13V11H19V13Z","mdi:format-list-bulleted-square":"M3,4H7V8H3V4M9,5V7H21V5H9M3,10H7V14H3V10M9,11V13H21V11H9M3,16H7V20H3V16M9,17V19H21V17H9","mdi:clipboard-check-outline":"M19,3H14.82C14.4,1.84 13.3,1 12,1C10.7,1 9.6,1.84 9.18,3H5A2,2 0 0,0 3,5V19A2,2 0 0,0 5,21H19A2,2 0 0,0 21,19V5A2,2 0 0,0 19,3M12,3A1,1 0 0,1 13,4A1,1 0 0,1 12,5A1,1 0 0,1 11,4A1,1 0 0,1 12,3M7,7H17V5H19V19H5V5H7V7M7.5,13.5L9,12L11,14L15.5,9.5L17,11L11,17L7.5,13.5Z","mdi:account-group-outline":"M12,5A3.5,3.5 0 0,0 8.5,8.5A3.5,3.5 0 0,0 12,12A3.5,3.5 0 0,0 15.5,8.5A3.5,3.5 0 0,0 12,5M12,7A1.5,1.5 0 0,1 13.5,8.5A1.5,1.5 0 0,1 12,10A1.5,1.5 0 0,1 10.5,8.5A1.5,1.5 0 0,1 12,7M5.5,8A2.5,2.5 0 0,0 3,10.5C3,11.44 3.53,12.25 4.29,12.68C4.65,12.88 5.06,13 5.5,13C5.94,13 6.35,12.88 6.71,12.68C7.08,12.47 7.39,12.17 7.62,11.81C6.89,10.86 6.5,9.7 6.5,8.5C6.5,8.41 6.5,8.31 6.5,8.22C6.2,8.08 5.86,8 5.5,8M18.5,8C18.14,8 17.8,8.08 17.5,8.22C17.5,8.31 17.5,8.41 17.5,8.5C17.5,9.7 17.11,10.86 16.38,11.81C16.5,12 16.63,12.15 16.78,12.3C16.94,12.45 17.1,12.58 17.29,12.68C17.65,12.88 18.06,13 18.5,13C18.94,13 19.35,12.88 19.71,12.68C20.47,12.25 21,11.44 21,10.5A2.5,2.5 0 0,0 18.5,8M12,14C9.66,14 5,15.17 5,17.5V19H19V17.5C19,15.17 14.34,14 12,14M4.71,14.55C2.78,14.78 0,15.76 0,17.5V19H3V17.07C3,16.06 3.69,15.22 4.71,14.55M19.29,14.55C20.31,15.22 21,16.06 21,17.07V19H24V17.5C24,15.76 21.22,14.78 19.29,14.55M12,16C13.53,16 15.24,16.5 16.23,17H7.77C8.76,16.5 10.47,16 12,16Z","mdi:percent-outline":"M18.5 3.5L20.5 5.5L5.5 20.5L3.5 18.5L18.5 3.5M7 4C8.66 4 10 5.34 10 7C10 8.66 8.66 10 7 10C5.34 10 4 8.66 4 7C4 5.34 5.34 4 7 4M17 14C18.66 14 20 15.34 20 17C20 18.66 18.66 20 17 20C15.34 20 14 18.66 14 17C14 15.34 15.34 14 17 14M7 6C6.45 6 6 6.45 6 7C6 7.55 6.45 8 7 8C7.55 8 8 7.55 8 7C8 6.45 7.55 6 7 6M17 16C16.45 16 16 16.45 16 17C16 17.55 16.45 18 17 18C17.55 18 18 17.55 18 17C18 16.45 17.55 16 17 16Z","mdi:check-decagram-outline":"M23 12L20.6 9.2L20.9 5.5L17.3 4.7L15.4 1.5L12 3L8.6 1.5L6.7 4.7L3.1 5.5L3.4 9.2L1 12L3.4 14.8L3.1 18.5L6.7 19.3L8.6 22.5L12 21L15.4 22.5L17.3 19.3L20.9 18.5L20.6 14.8L23 12M18.7 16.9L16 17.5L14.6 19.9L12 18.8L9.4 19.9L8 17.5L5.3 16.9L5.5 14.1L3.7 12L5.5 9.9L5.3 7.1L8 6.5L9.4 4.1L12 5.2L14.6 4.1L16 6.5L18.7 7.1L18.5 9.9L20.3 12L18.5 14.1L18.7 16.9M16.6 7.6L18 9L10 17L6 13L7.4 11.6L10 14.2L16.6 7.6Z","mdi:magnify":"M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z","mdi:home-thermometer-outline":"M19 8C20.11 8 21 8.9 21 10V16.76C21.61 17.31 22 18.11 22 19C22 20.66 20.66 22 19 22C17.34 22 16 20.66 16 19C16 18.11 16.39 17.31 17 16.76V10C17 8.9 17.9 8 19 8M19 9C18.45 9 18 9.45 18 10V11H20V10C20 9.45 19.55 9 19 9M12 5.69L7 10.19V18H14.1L14 19L14.1 20H5V12H2L12 3L16.4 6.96C15.89 7.4 15.5 7.97 15.25 8.61L12 5.69Z","mdi:calendar-clock-outline":"M6 1V3H5C3.89 3 3 3.89 3 5V19C3 20.1 3.89 21 5 21H11.1C12.36 22.24 14.09 23 16 23C19.87 23 23 19.87 23 16C23 14.09 22.24 12.36 21 11.1V5C21 3.9 20.11 3 19 3H18V1H16V3H8V1M5 5H19V7H5M5 9H19V9.67C18.09 9.24 17.07 9 16 9C12.13 9 9 12.13 9 16C9 17.07 9.24 18.09 9.67 19H5M16 11.15C18.68 11.15 20.85 13.32 20.85 16C20.85 18.68 18.68 20.85 16 20.85C13.32 20.85 11.15 18.68 11.15 16C11.15 13.32 13.32 11.15 16 11.15M15 13V16.69L18.19 18.53L18.94 17.23L16.5 15.82V13Z","mdi:radar":"M19.07,4.93L17.66,6.34C19.1,7.79 20,9.79 20,12A8,8 0 0,1 12,20A8,8 0 0,1 4,12C4,7.92 7.05,4.56 11,4.07V6.09C8.16,6.57 6,9.03 6,12A6,6 0 0,0 12,18A6,6 0 0,0 18,12C18,10.34 17.33,8.84 16.24,7.76L14.83,9.17C15.55,9.9 16,10.9 16,12A4,4 0 0,1 12,16A4,4 0 0,1 8,12C8,10.14 9.28,8.59 11,8.14V10.28C10.4,10.63 10,11.26 10,12A2,2 0 0,0 12,14A2,2 0 0,0 14,12C14,11.26 13.6,10.62 13,10.28V2H12A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12C22,9.24 20.88,6.74 19.07,4.93Z","mdi:waves":"M20,12H22V14H20C18.62,14 17.26,13.65 16,13C13.5,14.3 10.5,14.3 8,13C6.74,13.65 5.37,14 4,14H2V12H4C5.39,12 6.78,11.53 8,10.67C10.44,12.38 13.56,12.38 16,10.67C17.22,11.53 18.61,12 20,12M20,6H22V8H20C18.62,8 17.26,7.65 16,7C13.5,8.3 10.5,8.3 8,7C6.74,7.65 5.37,8 4,8H2V6H4C5.39,6 6.78,5.53 8,4.67C10.44,6.38 13.56,6.38 16,4.67C17.22,5.53 18.61,6 20,6M20,18H22V20H20C18.62,20 17.26,19.65 16,19C13.5,20.3 10.5,20.3 8,19C6.74,19.65 5.37,20 4,20H2V18H4C5.39,18 6.78,17.53 8,16.67C10.44,18.38 13.56,18.38 16,16.67C17.22,17.53 18.61,18 20,18Z","mdi:clock-outline":"M12,20A8,8 0 0,0 20,12A8,8 0 0,0 12,4A8,8 0 0,0 4,12A8,8 0 0,0 12,20M12,2A10,10 0 0,1 22,12A10,10 0 0,1 12,22C6.47,22 2,17.5 2,12A10,10 0 0,1 12,2M12.5,7V12.25L17,14.92L16.25,16.15L11,13V7H12.5Z","mdi:gamepad-variant-outline":"M6,9H8V11H10V13H8V15H6V13H4V11H6V9M18.5,9A1.5,1.5 0 0,1 20,10.5A1.5,1.5 0 0,1 18.5,12A1.5,1.5 0 0,1 17,10.5A1.5,1.5 0 0,1 18.5,9M15.5,12A1.5,1.5 0 0,1 17,13.5A1.5,1.5 0 0,1 15.5,15A1.5,1.5 0 0,1 14,13.5A1.5,1.5 0 0,1 15.5,12M17,5A7,7 0 0,1 24,12A7,7 0 0,1 17,19C15.04,19 13.27,18.2 12,16.9C10.73,18.2 8.96,19 7,19A7,7 0 0,1 0,12A7,7 0 0,1 7,5H17M7,7A5,5 0 0,0 2,12A5,5 0 0,0 7,17C8.64,17 10.09,16.21 11,15H13C13.91,16.21 15.36,17 17,17A5,5 0 0,0 22,12A5,5 0 0,0 17,7H7Z","mdi:bell-outline":"M10 21H14C14 22.1 13.1 23 12 23S10 22.1 10 21M21 19V20H3V19L5 17V11C5 7.9 7 5.2 10 4.3V4C10 2.9 10.9 2 12 2S14 2.9 14 4V4.3C17 5.2 19 7.9 19 11V17L21 19M17 11C17 8.2 14.8 6 12 6S7 8.2 7 11V18H17V11Z","mdi:chart-line":"M16,11.78L20.24,4.45L21.97,5.45L16.74,14.5L10.23,10.75L5.46,19H22V21H2V3H4V17.54L9.5,8L16,11.78Z","mdi:play-circle-outline":"M12,20C7.59,20 4,16.41 4,12C4,7.59 7.59,4 12,4C16.41,4 20,7.59 20,12C20,16.41 16.41,20 12,20M12,2A10,10 0 0,0 2,12A10,10 0 0,0 12,22A10,10 0 0,0 22,12A10,10 0 0,0 12,2M10,16.5L16,12L10,7.5V16.5Z"};
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function read() {
    try { var j = JSON.parse(W.localStorage.getItem(KEY)); return j && j.v === 1 && Array.isArray(j.apps) ? j : null; } catch (e) { return null; }
  }
  /* Where Home goes: the dashboard last open in this browser, on the page it
     was left on. The page is dropped after two hours. */
  function homePath() {
    try {
      var j = JSON.parse(W.localStorage.getItem("purdy-house-home"));
      if (j && /^\/[\w-]+(\/[\w-]+)?(#[\w~-]+)?$/.test(j.path)) return Date.now() - j.at < 7200000 ? j.path : j.path.split("#")[0];
    } catch (e) {}
    return "/skylight-phone";
  }
  function topWin() { try { if (W.top && W.top.document) return W.top; } catch (e) {} return W; }
  /* In an ingress frame the parent is same-origin, so HA's live hass is one
     property away: the facts stay live there too. */
  function liveHass(h) {
    if (h && h.states) return h;
    try { var ha = topWin().document.querySelector("home-assistant"); return ha && ha.hass && ha.hass.states ? ha.hass : null; } catch (e) { return null; }
  }
  function live(H, ids) {
    return [].concat(ids || []).map(function (id) { return H && H.states ? H.states[id] : null; }).filter(function (s) { return s && !/^(unknown|unavailable)$/.test(s.state); });
  }
  /* One fact per app: a thermostat's goal, a positive count with its unit, an
     attribute, a temperature, else the state. A missing reading is "". */
  function hint(a, H) {
    if (!a.hint || !H) return null;
    var st = live(H, a.hint);
    if (!st.length) return "";
    if (a.hint_attr) {
      var at = st[0].attributes || {}, ks = [].concat(a.hint_attr);
      for (var i = 0; i < ks.length; i++) { var v = at[ks[i]]; if (v !== null && v !== undefined && String(v).trim() !== "") return String(v).trim(); }
      return "";
    }
    var cl = st.filter(function (s) { return /^(climate|weather)\./.test(s.entity_id); })[0];
    if (/^weather\.|temp/.test(String([].concat(a.hint)[0]))) {
      var t0 = Number(/^weather\./.test(st[0].entity_id) ? st[0].attributes.temperature : st[0].state);
      return isFinite(t0) ? Math.round(t0) + "\u00b0" : "";
    }
    if (cl) { var t = Number(cl.attributes.temperature); return isFinite(t) && cl.attributes.temperature !== null ? Math.round(t) + "\u00b0" + (a.hint_unit || "") : ""; }
    var nums = st.map(function (s) { return Number(s.state); });
    if (nums.every(function (x) { return isFinite(x); })) { var sum = nums.reduce(function (p, x) { return p + x; }, 0); return sum > 0 ? Math.round(sum) + (a.hint_unit || "") : ""; }
    var s = String(st[0].state).trim();
    return /^(none|nothing\b.*|)$/i.test(s) ? "" : s;
  }
  function icon(name, color) {
    if (name && name.charAt(0) === "<") return name;
    var p = ICONS[name] || (/^M[\d\s.,-]/.test(name || "") ? name : "");
    if (p) return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="' + esc(color || "currentColor") + '" d="' + p + '"></path></svg>';
    if (W.customElements && W.customElements.get("ha-icon")) return '<ha-icon icon="' + esc(name) + '"></ha-icon>';
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="5" fill="' + esc(color || "currentColor") + '"></circle></svg>';
  }
  /* Panels move HA's router; an ingress frame moves its parent's. */
  function go(path) {
    var T = topWin();
    try {
      T.history.pushState(null, "", path);
      var ev = new T.Event("location-changed", { bubbles: true, composed: true });
      ev.detail = { replace: false };
      T.dispatchEvent(ev);
    } catch (e) { try { T.location.href = path; } catch (e2) { W.location.href = path; } }
  }
  function here() { try { return topWin().location.pathname; } catch (e) { return W.location.pathname; } }
  function isHere(p) { var h = here(); return h === p || h.indexOf(p + "/") === 0; }

  /* ---- the icon cards ----
     An app's icon IS its live card: the goal on a dial, tonight's dish, the
     sky outside, the newest word. The name sits under it, as on a phone. */
  var ART_OF = { "mdi:thermostat": "climate", "mdi:chef-hat": "kitchen", "mdi:car-wrench": "garage", "mdi:account-voice": "words", "mdi:bell-ring-outline": "bell", "mdi:gamepad-variant-outline": "games", "mdi:weather-partly-cloudy": "weather" };
  var GROUND = {
    climate: ["#FF9457", "#CF4318"], kitchen: ["#8290FF", "#3E49D6"], garage: ["#8C9BB2", "#46546A"], words: ["#FFC25C", "#E07F0C"],
    bell: ["#3FB9A8", "#176F64"], games: ["#B27BF4", "#6C2FC4"], notes: ["#5A677C", "#2A3343"], ha: ["#41C4FA", "#0B86C4"]
  };
  function svg(inner, cls) { return '<svg class="a ' + (cls || "") + '" viewBox="0 0 100 100" aria-hidden="true">' + inner + "</svg>"; }
  function arc(f) { /* a 270 degree dial, f 0..1 */
    var C = 2 * Math.PI * 34, L = C * 0.75;
    var d = function (v, o) { return '<circle cx="50" cy="51" r="34" fill="none" stroke="#fff" stroke-opacity="' + o + '" stroke-width="9" stroke-linecap="round" stroke-dasharray="' + (L * v).toFixed(1) + " " + C.toFixed(1) + '" transform="rotate(135 50 51)"/>'; };
    return d(1, ".3") + (f > 0 ? d(f, "1") : "");
  }
  function sky(cond, night) {
    var wet = /rain|pour|hail|lightning/.test(cond), snow = /snow/.test(cond), cloud = /cloud|fog|wind|exceptional/.test(cond) || wet || snow, part = /partly/.test(cond);
    var g = night ? ["#33508F", "#101B3A"] : wet ? ["#7D93AE", "#3F5672"] : cloud && !part ? ["#93AFCB", "#54708F"] : ["#58ACF2", "#1B6BC4"];
    var orb = night ? '<path d="M72 14a19 19 0 1 0 14 30 16 16 0 0 1-14-30z" fill="#F2F0DA"/><g fill="#fff"><circle cx="22" cy="20" r="1.5"/><circle cx="41" cy="13" r="1.1"/><circle cx="33" cy="34" r="1.1"/></g>'
      : '<circle cx="71" cy="29" r="22" fill="#FFE08A" opacity=".35"/><circle cx="71" cy="29" r="15" fill="#FFD04A"/>';
    var cl = cloud ? '<path d="M37 47a11 11 0 0 1 1-22 15 15 0 0 1 28-2 12.500 12.500 0 0 1 4 24z" fill="#fff" fill-opacity="' + (night ? ".62" : ".94") + '"/>' : "";
    var dr = wet ? '<g stroke="#DDF0FF" stroke-width="3" stroke-linecap="round"><path d="M41 53l-3 7M53 53l-3 7M65 53l-3 7"/></g>' : snow ? '<g fill="#fff"><circle cx="41" cy="56" r="2.300"/><circle cx="53" cy="60" r="2.300"/><circle cx="65" cy="56" r="2.300"/></g>' : "";
    return { g: g, art: svg((cloud && !part ? "" : orb) + cl + dr) };
  }
  var ART = {
    garage: '<path d="M10 62V49c0-3 2-5 5-5h24l9-14c1.500-2.400 3.500-3.500 6.500-3.500H70c3 0 5 1.300 6.300 4L82 45l6 2c2.700 1 4 2.600 4 5.500V62c0 2-1.300 3.300-3.300 3.300h-4.200a10.500 10.500 0 0 0-21 0H38a10.500 10.500 0 0 0-21 0h-3.700C11.300 65.300 10 64 10 62z" fill="#fff"/><path d="M50 44l7-10.500c.6-1 1.400-1.500 2.600-1.500H63v12zM67.500 32h3c1.400 0 2.300.6 2.900 1.900L78 44H67.500z" fill="#5b6a81"/><g><circle cx="27.500" cy="66" r="7.500" fill="#fff"/><circle cx="74" cy="66" r="7.500" fill="#fff"/><circle cx="27.500" cy="66" r="3" fill="#5b6a81"/><circle cx="74" cy="66" r="3" fill="#5b6a81"/></g>',
    games: '<path d="M31 33h38c12 0 18 9 20 22 1.500 10-1 17-8 17-8 0-9-10-17-10H36c-8 0-9 10-17 10-7 0-9.500-7-8-17 2-13 8-22 20-22z" fill="#fff"/><path d="M33 41v12M27 47h12" stroke="#7A3BD0" stroke-width="5" stroke-linecap="round"/><circle cx="64" cy="51" r="3.800" fill="#7A3BD0"/><circle cx="72" cy="43" r="3.800" fill="#7A3BD0"/>',
    bell: '<path d="M50 18a5 5 0 0 1 5 5v1.500C66 27 72 35.500 72 47v13l7 8.500V73H21v-4.500L28 60V47c0-11.500 6-20 17-22.500V23a5 5 0 0 1 5-5z" fill="#fff"/><path d="M42 77h16a8 8 0 0 1-16 0z" fill="#fff" opacity=".75"/>',
    kitchen: '<path d="M16 50h68c0 19-13 31-34 31S16 69 16 50z" fill="#fff"/><path d="M37 40c-5-6 5-9 0-16M50 40c-5-6 5-9 0-16M63 40c-5-6 5-9 0-16" stroke="#fff" stroke-opacity=".7" stroke-width="4" fill="none" stroke-linecap="round"/>',
    words: '<path d="M24 20h52c7 0 12 5 12 12v24c0 7-5 12-12 12H47L31 82V68h-7c-7 0-12-5-12-12V32c0-7 5-12 12-12z" fill="#fff"/>',
    notes: '<path d="M22 26h56c4 0 7 3 7 7v34c0 4-3 7-7 7H22c-4 0-7-3-7-7V33c0-4 3-7 7-7z" fill="#fff"/><path d="M28 40h30M28 50h44M28 60h22" stroke="#46546A" stroke-width="4.500" stroke-linecap="round"/>',
    ha: '<path d="M50 17l34 33v29c0 2.500-1.500 4-4 4H20c-2.500 0-4-1.500-4-4V50z" fill="#fff"/><path d="M50 82V46M50 68L35 55M50 62l14-12" stroke="#1698D6" stroke-width="5" stroke-linecap="round" fill="none"/><g fill="#fff" stroke="#1698D6" stroke-width="4.500"><circle cx="50" cy="42" r="5.500"/><circle cx="33" cy="53" r="5"/><circle cx="66" cy="48" r="5"/></g>'
  };
  function tile(a, H, fresh) {
    var art = a.art || ART_OF[a.icon] || "", f = hint(a, H);
    if (f === null) f = fresh ? a.cached || "" : "";
    var g = GROUND[art] || [a.color || "#6B7A8F", a.color || "#46546A"], inner = "", say = f;
    if (art === "climate") {
      var n = parseFloat(f), cl = live(H, a.hint).filter(function (s) { return /^climate\./.test(s.entity_id); })[0];
      if (cl && cl.state === "cool") g = ["#6AB4FF", "#1D5FD1"];
      inner = svg(arc(isFinite(n) ? Math.max(0.04, Math.min(1, (n - 58) / 24)) : 0)) + '<b class="mid">' + (isFinite(n) ? Math.round(n) + "\u00b0" : "") + "</b>";
    } else if (art === "weather") {
      var we = live(H, a.hint).filter(function (s) { return /^weather\./.test(s.entity_id); })[0], sun = live(H, "sun.sun")[0], hr = new Date().getHours();
      var k = sky(we ? we.state : "", sun ? sun.state === "below_horizon" : hr < 7 || hr > 19);
      g = k.g; inner = k.art + '<b class="low">' + esc(f) + "</b>";
    } else if (art === "kitchen") {
      var ks = live(H, a.hint)[0], dish = ks && ks.attributes && f ? String(ks.attributes.svg || "") : "";
      /* The dish is drawn by the Kitchen app in this same origin; anything
         that is not a plain drawing is refused. */
      if (!/^<svg[\s>]/.test(dish) || /<script|\son\w+\s*=|javascript:|<foreignObject/i.test(dish)) dish = "";
      inner = (dish ? '<span class="dish">' + dish + "</span>" : svg(ART.kitchen, f ? "up" : "")) + (f ? '<span class="say">' + esc(f) + "</span>" : "");
    } else if (art === "words") {
      inner = svg(ART.words) + (f ? '<b class="word" style="font-size:' + (f.length > 9 ? 13 : f.length > 6 ? 16 : 20) + 'px">' + esc(f) + "</b>" : "");
    } else if (ART[art]) {
      inner = svg(ART[art], f && art === "bell" ? "up" : "") + (f && art === "bell" ? '<span class="say one">' + esc(f) + "</span>" : "");
    } else {
      inner = '<span class="gl">' + icon(a.icon || "mdi:application-outline", "#fff") + "</span>";
    }
    var n2 = a.badge ? live(H, a.badge).map(function (s) { return Number(s.state); }).filter(isFinite).reduce(function (p, x) { return p + x; }, 0) : Number(a.count) || 0;
    /* No badge of its own: a count of things due IS the badge. */
    if (!a.badge && art === "garage" && parseInt(f, 10) > 0) n2 = parseInt(f, 10);
    return { say: String(say || "") + (n2 > 0 ? " " + n2 : ""), html: '<span class="hn-t" style="--a:' + esc(g[0]) + ";--b:" + esc(g[1]) + '">' + inner + (n2 > 0 ? '<i class="hn-n">' + (n2 > 99 ? "99+" : n2) + "</i>" : "") + '</span><span class="hn-nm">' + esc(a.name) + "</span>" };
  }
  var TILES = ".hn-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 12px}"
    + ".hn-c{all:unset;box-sizing:border-box;display:block;min-width:0;cursor:pointer;text-align:center;-webkit-tap-highlight-color:transparent}"
    + ".hn-c:focus-visible .hn-t{outline:3px solid #fff;outline-offset:2px}.hn-c:active .hn-t{transform:scale(.95)}"
    + ".hn-t{position:relative;display:block;aspect-ratio:1;border-radius:26px;background:linear-gradient(165deg,var(--a),var(--b));color:#fff;overflow:visible;transition:transform .16s;box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 8px 18px -10px rgba(0,0,0,.55)}"
    + ".hn-t .a{position:absolute;inset:0;width:100%;height:100%;display:block}.hn-t .a.up{inset:-2% 13% 28%;width:74%;height:74%}"
    + ".hn-t b{position:absolute;font-weight:700;letter-spacing:-.03em;font-variant-numeric:tabular-nums;line-height:1}"
    + ".hn-t .mid{inset:0;display:flex;align-items:center;justify-content:center;font-size:30px;padding:2px 0 0 6px}.hn-t .low{left:12px;bottom:11px;font-size:34px;text-shadow:0 1px 6px rgba(0,20,60,.35)}"
    + ".hn-t .word{left:12%;right:12%;top:20%;height:48%;display:flex;align-items:center;justify-content:center;color:#8A4A00;letter-spacing:-.02em}"
    + ".hn-t .say{position:absolute;left:8px;right:8px;bottom:9px;font-size:12px;line-height:1.15;font-weight:650;text-wrap:balance;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.hn-t .say.one{-webkit-line-clamp:1}"
    + ".hn-t .dish{position:absolute;left:0;right:0;top:-6%;height:80%;display:flex;align-items:center;justify-content:center}.hn-t .dish svg{width:100%;height:100%;display:block}"
    + ".hn-t .gl{position:absolute;inset:26%;display:block;--mdc-icon-size:100%}.hn-t .gl svg,.hn-t .gl ha-icon{width:100%;height:100%;display:block}"
    + ".hn-n{position:absolute;right:-5px;top:-6px;min-width:24px;height:24px;box-sizing:border-box;padding:0 6px;border-radius:12px;background:#FFB547;color:#2a1a00;font-style:normal;font-size:13px;font-weight:750;line-height:24px;text-align:center;box-shadow:0 0 0 3px var(--hn-ground,#161c28)}"
    + ".hn-nm{display:block;margin-top:7px;font-size:13px;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".hn-c[aria-current] .hn-t{outline:3px solid var(--ink,#fff);outline-offset:3px}";

  /* Every icon card: the apps, the notification log, Home Assistant. */
  function cards(nav, H, tab) {
    var fresh = Date.now() - (Number(nav.at) || 0) < FRESH_MS, ti = tab === undefined ? "" : ' tabindex="' + tab + '"';
    var out = nav.apps.map(function (a) {
      var t = tile(a, H, fresh);
      return '<a class="hn-c" href="' + esc(a.path) + '"' + ti + (isHere(a.path) ? ' aria-current="page"' : "") + ' aria-label="' + esc(a.name + (t.say ? ", " + t.say : "")) + '">' + t.html + "</a>";
    });
    if (nav.notes) {
      var n = tile({ name: "Notifications", art: "notes", badge: nav.notes.entity || null, count: nav.notes.count }, H, fresh);
      out.push('<a class="hn-c" href="' + esc(nav.home + "#notifications") + '"' + ti + ' aria-label="Notifications' + esc(n.say) + '">' + n.html + "</a>");
    }
    out.push('<button class="hn-c" type="button" data-ha' + ti + ">" + tile({ name: "Home Assistant", art: "ha" }, H, fresh).html + "</button>");
    return out.join("");
  }

  /* ---- bar and rail ---- */
  var CSS = ":host{all:initial;font-family:Inter,-apple-system,'SF Pro Text',system-ui,sans-serif;-webkit-font-smoothing:antialiased;position:fixed;z-index:60;box-sizing:border-box;color:var(--ink)}"
    + "*{box-sizing:border-box}button,a{-webkit-tap-highlight-color:transparent}"
    + ".b{all:unset;box-sizing:border-box;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:0;height:56px;border-radius:22px;font-size:11px;font-weight:600;color:var(--dim);cursor:pointer;text-align:center;line-height:1.15}"
    + ".b svg,.b ha-icon{width:24px;height:24px;--mdc-icon-size:24px;flex:none;display:block}.b span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".b:focus-visible{outline:2px solid var(--acc);outline-offset:-2px}"
    + "svg.ln{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}"
    + ".b[aria-current]{color:var(--acc);background:var(--cur)}"
    + ".b.go{color:var(--gon,var(--on));background:var(--go,var(--acc))}"
    /* An app with one page and one thing to do: the action takes the middle of the bar. */
    + ":host(.phone) .big{grid-auto-columns:auto;grid-template-columns:68px minmax(0,1fr) 68px;gap:4px}:host(.phone) .big .go{flex-direction:row;gap:10px;font-size:15.5px;font-weight:700;border-radius:24px}.b em{font-style:normal}:host(.phone) .big .go b,.b em{display:none}.b b{font-weight:inherit}:host(.phone) .big .go em{display:inline}"
    + ".b i{position:absolute;top:3px;left:calc(50% + 6px);min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#FFB547;color:#2a1a00;font-style:normal;font-size:11px;font-weight:750;line-height:18px}"
    + ".bar{position:relative;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);height:64px;padding:4px 6px;border-radius:28px;background:var(--bg);box-shadow:0 14px 34px -12px rgba(0,0,0,.45),0 0 0 1px var(--line)}"
    + ":host(.phone){left:12px;right:12px;bottom:calc(10px + var(--sa-bottom,env(safe-area-inset-bottom,0px)))}"
    + ":host(.wide){top:0;bottom:0;width:88px;padding:12px}:host(.desk){width:120px;padding:16px}"
    + ".rail{display:flex;flex-direction:column;justify-content:safe center;height:100%;padding:10px 6px;border-radius:28px;background:var(--bg);box-shadow:0 0 0 1px var(--line);overflow:hidden auto;scrollbar-width:none}.rail::-webkit-scrollbar{display:none}"
    + ".rail .b{flex:0 1 66px;min-height:40px;height:auto}.rail hr{all:unset;display:block;height:1px;flex:none;margin:8px 14px;background:var(--line)}"
    + ":host(.wide) .b{font-size:10.5px;border-radius:18px}.rail .b span{white-space:normal;text-wrap:balance}:host(.desk) .b{font-size:12px;border-radius:20px}"
    + ".scrim{position:fixed;inset:0;background:rgba(8,12,20,.55);opacity:0;pointer-events:none;transition:opacity .18s}"
    + ".tray{position:absolute;left:0;right:0;bottom:76px;padding:20px 18px 18px;border-radius:32px;background:var(--bg);--hn-ground:var(--bg);box-shadow:0 24px 60px rgba(0,0,0,.45);transform:translateY(14px) scale(.98);transform-origin:90% 100%;opacity:0;visibility:hidden;transition:transform .2s cubic-bezier(.2,.8,.3,1),opacity .16s,visibility 0s .2s;max-height:calc(100dvh - 120px);overflow:hidden auto}"
    + ":host(.open) .scrim{opacity:1;pointer-events:auto}:host(.open) .tray{transform:none;opacity:1;visibility:visible;transition-delay:0s}"
    + ":host(.wide) .tray{left:100%;right:auto;bottom:auto;top:50%;width:420px;transform:translate(-14px,-50%);margin-left:4px}:host(.wide.open) .tray{transform:translate(0,-50%)}"
    + ":host(.solo) .bar{display:none}:host(.solo) .tray{bottom:0}"
    + "@media (prefers-reduced-motion:reduce){.tray,.scrim,.hn-t{transition:none}}@media print{:host{display:none!important}}"
    + TILES;
  var HOMEI = ICONS["mdi:home-variant-outline"];
  var APPSI = "M4 4h4v4H4V4zm6 0h4v4h-4V4zm6 0h4v4h-4V4zM4 10h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4zM4 16h4v4H4v-4zm6 0h4v4h-4v-4zm6 0h4v4h-4v-4z";
  var XI = "M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z";
  function pal(o) {
    var acc = o.accent || "#6b4fe0", dark = !!o.dark;
    /* goInk: the action button keeps the app's own colour, with this on top of it. */
    var go = o.goInk ? ";--go:" + acc + ";--gon:" + o.goInk : "";
    return dark
      ? "--bg:" + (o.surface || "#161c28") + ";--ink:#edf1f7;--dim:#a3aec0;--line:rgba(255,255,255,.07);--cur:color-mix(in srgb," + acc + " 24%,transparent);--acc:color-mix(in srgb," + acc + " 62%,#fff);--on:#10131a" + go
      : "--bg:" + (o.surface || "#fff") + ";--ink:#1d2430;--dim:#5b6577;--line:rgba(20,30,50,.08);--cur:color-mix(in srgb," + acc + " 13%,transparent);--acc:color-mix(in srgb," + acc + " 72%,#000);--on:#fff" + go;
  }
  function bar(o) {
    o = o || {};
    var doc = W.document, host = doc.createElement("purdy-house-bar"), root = host.attachShadow({ mode: "open" });
    var opened = false, sig = "", mode = "", hadFocus = null;
    if (o.solo) host.classList.add("solo");
    if (o.z) host.style.zIndex = o.z;
    (o.root || doc.body).appendChild(host);
    function isDark() { var H = liveHass(o.hass); return o.dark != null ? !!o.dark : !!(H && H.themes && H.themes.darkMode); }
    function btn(k, label, ic, cls, badge, cur, long) {
      return '<button class="b ' + (cls || "") + '" type="button" data-k="' + esc(k) + '"' + (cur ? ' aria-current="page"' : "") + ">" + icon(ic) + "<span>" + (long ? "<b>" + esc(label) + "</b><em>" + esc(long) + "</em>" : esc(label)) + "</span>" + (badge ? "<i>" + esc(badge) + "</i>" : "") + "</button>";
    }
    function draw() {
      var nav = read(), tabs = (o.tabs || []).filter(Boolean), w = mode !== "phone";
      var own = tabs.map(function (t) { return btn("t:" + t.key, t.label, t.icon, t.go ? "go" : "", t.badge, t.key === o.current && !t.go, t.long); }).join("");
      var html = "<style>" + CSS + ":host{" + pal({ accent: o.accent, dark: isDark(), surface: o.surface, goInk: o.goInk }) + "}</style>";
      if (w) {
        html += '<nav class="rail" aria-label="House">' + btn("home", "Home", HOMEI) + (own ? "<hr>" + own : "") + (nav ? "<hr>" + nav.apps.filter(function (a) { return !isHere(a.path); }).map(function (a) { return btn("a:" + a.path, a.name, a.icon || "mdi:application-outline"); }).join("") : "") + "<hr>" + btn("ha", "HA", "mdi:home-assistant") + "</nav>";
      } else {
        html += '<div class="scrim"></div>' + (nav ? '<div class="tray" role="dialog" aria-label="Apps"' + (opened ? "" : " inert") + '><div class="hn-g">' + (opened ? cards(nav, liveHass(o.hass)) : "") + "</div></div>" : "")
          + '<nav class="bar' + (tabs.length === 1 && tabs[0].go ? " big" : "") + '" aria-label="House">' + btn("home", "Home", HOMEI) + own + '<button class="b" type="button" data-k="apps" aria-haspopup="dialog" aria-expanded="' + opened + '">' + icon(opened ? XI : APPSI) + "<span>Apps</span></button></nav>";
      }
      if (html === sig) return;
      sig = html;
      root.innerHTML = html;
    }
    function measure() {
      var ww = W.innerWidth, m = o.solo || (ww < WIDE && !o.wide) ? "phone" : ww < DESK ? "wide" : "wide desk";
      if (m !== mode) { if (mode) host.classList.remove.apply(host.classList, mode.split(" ")); host.classList.add.apply(host.classList, m.split(" ")); mode = m; if (m !== "phone") opened = false; host.classList.toggle("open", opened); draw(); }
      /* HA's own sidebar, when it is docked, pushes a panel right; the rail
         starts where the panel does. */
      var off = 0;
      if (m !== "phone") { var p = (o.root && o.root.host) || (o.root && o.root.parentElement) || host.parentElement; off = p && p.getBoundingClientRect ? Math.max(0, Math.round(p.getBoundingClientRect().left)) : 0; if (off > 400) off = 0; }
      host.style.left = m === "phone" ? "" : off + "px";
      if (o.solo) return;
      var st = doc.documentElement.style;
      st.setProperty("--house-l", m === "phone" ? "0px" : m === "wide" ? "88px" : "120px");
      st.setProperty("--house-b", m === "phone" ? "calc(84px + var(--sa-bottom,env(safe-area-inset-bottom,0px)))" : "0px");
    }
    function setOpen(v) {
      if (v === opened) return;
      opened = v; host.style.zIndex = v ? 90 : o.z || ""; draw(); host.getBoundingClientRect(); host.classList.toggle("open", v);
      if (v) { hadFocus = doc.activeElement; W.addEventListener("keydown", onKey, true); }
      else { W.removeEventListener("keydown", onKey, true); if (o.solo) setTimeout(remove, 220); else { var b = root.querySelector('[data-k="apps"]'); if (b && hadFocus) b.focus({ preventScroll: true }); } }
    }
    function onKey(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); } }
    function ha() { setOpen(false); if (o.onHA) o.onHA(); }
    root.addEventListener("click", function (e) {
      var el = e.target.closest ? e.target.closest("[data-k],a,[data-ha],.scrim") : null;
      if (!el) return;
      if (el.classList.contains("scrim")) return setOpen(false);
      if (el.hasAttribute("data-ha")) return ha();
      if (el.tagName === "A") {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
        e.preventDefault(); setOpen(false);
        if (!el.hasAttribute("aria-current")) go(el.getAttribute("href"));
        return;
      }
      var k = el.getAttribute("data-k");
      if (k === "home") return go(homePath());
      if (k === "ha") return ha();
      if (k === "apps") { if (!read()) return ha(); return setOpen(!opened); }
      setOpen(false);
      if (k.slice(0, 2) === "a:") return go(k.slice(2));
      if (o.onTab) o.onTab(k.slice(2));
    });
    W.addEventListener("resize", measure);
    var ro = W.ResizeObserver && host.parentElement ? new W.ResizeObserver(measure) : null;
    if (ro) ro.observe(host.parentElement);
    measure();
    function remove() {
      W.removeEventListener("resize", measure); W.removeEventListener("keydown", onKey, true); if (ro) ro.disconnect();
      if (host.parentNode) host.parentNode.removeChild(host);
    }
    return {
      el: host,
      update: function (n) { for (var k in n) o[k] = n[k]; draw(); measure(); if (!host.isConnected && o.root) o.root.appendChild(host); },
      open: function () { setOpen(true); }, close: function () { setOpen(false); }, remove: remove
    };
  }
  /* The app drawer with no bar under it. */
  function tray(o) {
    if (!read()) return false;
    var b = bar(Object.assign({}, o || {}, { solo: true, root: null }));
    b.open();
    return true;
  }
  W.PurdyHouse = { v: 3, bar: bar, tray: tray, tile: tile, cards: cards, css: TILES, home: homePath, go: go, available: function () { return !!read(); } };
  /* The name the apps knew before v3. */
  W.PurdyHouseDrawer = { v: 3, home: homePath, open: tray, close: function () {}, available: W.PurdyHouse.available };
})();
/* house-nav v3 END */
