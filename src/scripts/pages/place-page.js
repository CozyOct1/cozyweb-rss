const sendIcon = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22 2 11 13"></path>
    <path d="m22 2-7 20-4-9-9-4Z"></path>
  </svg>
`;

export function renderPlacePage(place) {
  return `
    <section class="page-section" id="${place.sectionId}">
      <div class="${place.overlayClass}" id="${place.overlayId}">
        <div class="map-title">
          <span class="eyebrow" data-i18n="${place.eyebrow}">${place.eyebrow}</span>
          <span class="main" data-i18n="${place.title}">${place.title}</span>
          <span class="sub">${place.coordinates}</span>
        </div>
      </div>
    </section>

    <div class="origin-detail place-dialog" id="${place.detailId}">
      <div class="pixel-chat" aria-label="${place.chatLabel}">
        <div class="pixel-chat-log" id="${place.key}-chat-log"></div>
        <div class="pixel-chat-composer">
          <input class="pixel-chat-input" id="${place.key}-chat-input" type="text" readonly aria-label="Preset question">
          <button class="pixel-chat-send" id="${place.key}-chat-send" type="button" aria-label="Send preset question">
            ${sendIcon}
          </button>
        </div>
      </div>
    </div>
  `;
}
