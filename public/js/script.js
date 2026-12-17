whenDOMReady(() => {
	// burger mobile menu
	const burger = document.querySelector('.burger')
	const menu = document.querySelector('.menu-mobile')
	if (burger && menu) burger.addEventListener('click', (event) => {
		event.preventDefault();
		burger.classList.toggle('close')
		menu.classList.toggle('show')
	})

	initLightbox()
	initUnitTips()

})

// Photo galleries and big images in posts: click to see the full-size photo
function initLightbox() {
	const galleries = [...document.querySelectorAll('.gal')]
	const images = [...document.querySelectorAll('#content article .text img')]
		.filter(img => !img.closest('.gal'))
	if (!galleries.length && !images.length) return

	const labels = document.documentElement.lang === 'en'
		? { close: 'Close', prev: 'Previous photo', next: 'Next photo' }
		: { close: 'Закрыть', prev: 'Предыдущее фото', next: 'Следующее фото' }
	const box = document.createElement('div')
	box.className = 'lightbox'
	box.hidden = true
	box.innerHTML = `
		<button class="lightbox-close" aria-label="${labels.close}">&times;</button>
		<button class="lightbox-prev" aria-label="${labels.prev}">&lsaquo;</button>
		<figure><img alt=""><figcaption></figcaption></figure>
		<button class="lightbox-next" aria-label="${labels.next}">&rsaquo;</button>
	`
	document.body.appendChild(box)
	const img = box.querySelector('img')
	const caption = box.querySelector('figcaption')
	let photos = []
	let index = 0

	function show(i) {
		index = (i + photos.length) % photos.length
		const photo = photos[index]
		img.src = photo.dataset.full || photo.src
		img.alt = photo.alt
		caption.textContent = photo.title || photo.alt
		box.classList.toggle('single', photos.length < 2)
	}
	function open(group, photo) {
		photos = group
		show(photos.indexOf(photo))
		box.hidden = false
		document.body.classList.add('lightbox-open')
	}
	function close() {
		box.hidden = true
		img.removeAttribute('src')
		document.body.classList.remove('lightbox-open')
	}

	galleries.forEach(gallery => {
		const group = [...gallery.querySelectorAll('img')]
		gallery.addEventListener('click', (event) => {
			if (event.target.tagName === 'IMG') open(group, event.target)
		})
	})

	// A single image is zoomable when a full-size copy exists or the photo is shown scaled down
	function markZoomable(photo) {
		if (photo.dataset.full || photo.naturalWidth > photo.clientWidth * 1.2) {
			photo.classList.add('zoomable')
		}
	}
	images.forEach(photo => {
		if (photo.complete) markZoomable(photo)
		else photo.addEventListener('load', () => markZoomable(photo))
		photo.addEventListener('click', () => {
			if (photo.classList.contains('zoomable')) open([photo], photo)
		})
	})

	box.addEventListener('click', (event) => {
		if (event.target.closest('.lightbox-prev')) show(index - 1)
		else if (event.target.closest('.lightbox-next')) show(index + 1)
		else if (event.target !== img) close()
	})
	document.addEventListener('keydown', (event) => {
		if (box.hidden) return
		if (event.key === 'Escape') close()
		if (event.key === 'ArrowLeft') show(index - 1)
		if (event.key === 'ArrowRight') show(index + 1)
	})
}

// Unit conversions in <abbr title="≈ …">: a bubble on hover, focus or tap (a title alone shows nothing on phones)
function initUnitTips() {
	const abbrs = [...document.querySelectorAll('abbr[title]')]
	if (!abbrs.length) return

	const tip = document.createElement('div')
	tip.className = 'unit-tip'
	tip.id = 'unit-tip'
	tip.setAttribute('role', 'tooltip')
	tip.hidden = true
	document.body.appendChild(tip)
	let current = null
	let line = 0

	// The text moves from `title` to `data-tip`, so the browser's own tooltip doesn't show on top of the bubble
	abbrs.forEach(abbr => {
		abbr.dataset.tip = abbr.title
		abbr.removeAttribute('title')
		abbr.tabIndex = 0
	})

	function show(abbr, point) {
		current = abbr
		tip.textContent = abbr.dataset.tip
		tip.hidden = false
		abbr.setAttribute('aria-describedby', tip.id)
		// An abbr broken across lines has several boxes: use the one that was tapped
		const rects = [...abbr.getClientRects()]
		if (point) line = Math.max(0, rects.findIndex(r => point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom))
		const rect = rects[Math.min(line, rects.length - 1)]
		const margin = 8
		const width = tip.offsetWidth
		const height = tip.offsetHeight
		let left = rect.left + rect.width / 2 - width / 2
		left = Math.max(margin, Math.min(left, document.documentElement.clientWidth - width - margin))
		const below = rect.bottom + margin + height <= window.innerHeight
		const top = below ? rect.bottom + margin : rect.top - margin - height
		tip.classList.toggle('above', !below)
		tip.style.left = `${left + window.scrollX}px`
		tip.style.top = `${top + window.scrollY}px`
	}
	function hide() {
		if (current) current.removeAttribute('aria-describedby')
		current = null
		tip.hidden = true
	}

	abbrs.forEach(abbr => {
		// A tap focuses the abbr (which shows the bubble) before `click` arrives: decide by what was open when the finger went down
		let wasOpen = false
		let mouse = false
		abbr.addEventListener('pointerdown', (event) => {
			wasOpen = current === abbr
			mouse = event.pointerType === 'mouse'
		})
		abbr.addEventListener('click', (event) => {
			event.stopPropagation()
			if (wasOpen && !mouse) hide()
			else show(abbr, { x: event.clientX, y: event.clientY })
			wasOpen = false
		})
		abbr.addEventListener('mouseenter', (event) => {
			if (matchMedia('(hover: hover)').matches) show(abbr, { x: event.clientX, y: event.clientY })
		})
		abbr.addEventListener('mouseleave', () => {
			if (matchMedia('(hover: hover)').matches && current === abbr) hide()
		})
		abbr.addEventListener('focus', () => { if (current !== abbr) { line = 0; show(abbr) } })
		abbr.addEventListener('blur', () => { if (current === abbr) hide() })
	})
	document.addEventListener('click', hide)
	document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hide() })
	// Keep the bubble next to its abbr when the layout changes: rotating the screen rewraps the text,
	// and phones fire `resize` when the address bar hides while scrolling. Move the bubble rather than close it
	let frame = 0
	function follow() {
		cancelAnimationFrame(frame)
		frame = requestAnimationFrame(() => { if (current) show(current) })
	}
	window.addEventListener('resize', follow)
	if ('ResizeObserver' in window) new ResizeObserver(follow).observe(document.documentElement)
}

function whenDOMReady(func) {
	if (document.readyState !== 'loading')
	  func()
	else
	  document.addEventListener('DOMContentLoaded', func)
}
