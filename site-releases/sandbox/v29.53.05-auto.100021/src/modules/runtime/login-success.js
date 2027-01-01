(function () {
  'use strict';

  const spinName = 'le-login-spin';
  const finishRingMs = 570;
  const checkDelayMs = 500;
  const checkDrawMs = 245;
  const ease = 'cubic-bezier(.42,0,.58,1)';
  function prepare(button) {
    button.classList.add('le-login-active');
    button.innerHTML = `<svg class="le-login-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <circle cx="12" cy="12" r="10.55" opacity=".19"/>
      <circle class="le-login-arc" cx="12" cy="12" r="10.55" pathLength="1"/>
      <path class="le-login-check" d="M6.6 12.25 L10.25 15.9 L17.55 8.25" pathLength="1" stroke-linejoin="round"/>
    </svg><span class="le-login-caption">登入中</span>`;
  }

  function complete(button) {
    const arc = button.querySelector('.le-login-arc');
    const check = button.querySelector('.le-login-check');
    const caption = button.querySelector('.le-login-caption');
    const progress = arc.getAnimations?.().find(animation => animation.animationName === spinName)
      ?.effect.getComputedTiming().progress ?? 0;
    const offset = -90 + progress * 360;
    const width = caption.getBoundingClientRect().width;
    button.classList.add('le-login-complete');
    caption.setAttribute('aria-hidden', 'true');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced || !arc.animate) {
      return new Promise(resolve => setTimeout(resolve, 220));
    }

    // Hand off from the current spinner angle and close the circle in place.
    arc.animate([
      {transform:`rotate(${offset}deg)`, strokeDashoffset:.76},
      {transform:`rotate(${offset + 230}deg)`, strokeDashoffset:0},
    ], {duration:finishRingMs, easing:ease});
    caption.animate([
      {width:`${width}px`, marginInlineStart:'10px', opacity:1},
      {width:'0px', marginInlineStart:'0px', opacity:0},
    ], {duration:200, easing:'ease-out'});
    check.animate([
      {strokeDashoffset:1, opacity:0},
      {strokeDashoffset:.94, opacity:1, offset:.17},
      {strokeDashoffset:0, opacity:1},
    ], {duration:checkDrawMs, delay:checkDelayMs, fill:'backwards', easing:ease});

    return new Promise(resolve => setTimeout(resolve, checkDelayMs + checkDrawMs + 400));
  }

  window.LeavesLoginMark = {prepare, complete};
})();
