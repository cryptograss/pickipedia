/**
 * PickiPedia: an embedded player is asked for only when the reader presses play
 * (EmbedVideoHooks::facade). Until then the iframe has no address, and nothing is
 * asked of YouTube, Spotify or anyone else.
 */
(function () {
	document.addEventListener('click', function (e) {
		var link = e.target.closest && e.target.closest('a.embedvideo-facade');
		if (!link) {
			return;
		}
		var wrap = link.closest('.embedvideo-facade-wrap');
		var frame = wrap && wrap.querySelector('iframe[data-ev-src]');
		if (!frame) {
			return;
		}
		e.preventDefault();
		var src = frame.getAttribute('data-ev-src');
		if (/^https:\/\/(www\.)?youtube(-nocookie)?\.com\//.test(src)) {
			src = src.replace(/[?&]$/, '');
			src += (src.indexOf('?') === -1 ? '?' : '&') + 'autoplay=1';
			frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen');
		}
		frame.removeAttribute('data-ev-src');
		frame.src = src;
		link.parentNode.removeChild(link);
	});
}());
