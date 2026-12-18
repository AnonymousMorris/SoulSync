// Loaded after init.js. This adapter applies a committed music route to the
// legacy shell; routing, permissions and history belong to TanStack Router.
function activateShellPage({ pageId, kind, navPageId = pageId }) {
    notifyPageWillChange(pageId);
    const hostId = kind === 'react' ? 'webui-react-root' : `${pageId}-page`;
    document.querySelectorAll('.page').forEach(page => {
        page.classList.toggle('active', page.id === hostId);
    });
    // Video navigation owns its own highlight.
    document.querySelectorAll('.nav-button[data-page]').forEach(btn => {
        const active = btn.dataset.page === navPageId;
        btn.classList.toggle('active', active);
        if (active) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
    });
    currentPage = pageId;
    if (typeof _updateSidebarLibraryBreadcrumb === 'function') _updateSidebarLibraryBreadcrumb();
    if (typeof _gsUpdateVisibility === 'function') _gsUpdateVisibility();
    const frame = requestAnimationFrame(() => {
        if (window.pageParticles && window._particlesEnabled !== false) window.pageParticles.setPage(pageId);
        if (window.workerOrbs) window.workerOrbs.setPage(pageId);
    });
    // The router effect cancels pending initialization when leaving the route,
    // including a rapid visit back to the same page. Paint before loading.
    const cancelInit = kind === 'legacy'
        ? _scheduleHeavyInit(() => { void loadPageData(pageId); })
        : null;
    return () => {
        cancelAnimationFrame(frame);
        cancelInit?.();
    };
}

function openDownloadMissingAlbumWorkflow(input) {
    if (typeof openDownloadMissingModalForArtistAlbum !== 'function') {
        throw new Error('Download workflow host is not ready yet');
    }
    return openDownloadMissingModalForArtistAlbum(
        input.virtualPlaylistId, input.playlistName, input.tracks, input.album, input.artist, false,
    );
}

function openAddToWishlistAlbumWorkflow(input) {
    if (typeof openAddToWishlistModal !== 'function') {
        throw new Error('Wishlist workflow host is not ready yet');
    }
    return openAddToWishlistModal(input.album, input.artist, input.tracks, input.albumType);
}

window.SoulSyncWorkflowActions = {
    openDownloadMissingAlbum: openDownloadMissingAlbumWorkflow,
    openAddToWishlistAlbum: openAddToWishlistAlbumWorkflow,
    notify(message, type) {
        if (typeof showToast === 'function') showToast(message, type);
    },
};

window.SoulSyncWebShellBridge = {
    getCurrentProfileContext() {
        return getCurrentProfileContext();
    },
    isPageAllowed(pageId) {
        return isPageAllowed(pageId);
    },
    getProfileHomePage() {
        return getProfileHomePage();
    },
    activatePage: activateShellPage,
    navigateToArtistDetail(artistId, artistName, sourceOverride) {
        return navigateToArtistDetail(artistId, artistName, sourceOverride);
    },
    navigateToLabelDetail(labelId, labelName) {
        return navigateToLabelDetail(labelId, labelName);
    },
    playLibraryTrack(track, albumTitle, artistName) {
        return playLibraryTrack(track, albumTitle, artistName);
    },
    startStream(searchResult) {
        return startStream(searchResult);
    },
    showLoadingOverlay(message) {
        return showLoadingOverlay(message);
    },
    hideLoadingOverlay() {
        return hideLoadingOverlay();
    },
};

// Capture-phase link handling runs before the mobile drawer's listeners, so
// the scroll-versus-tap guard must live here, ahead of the navigation handler.
const _TAP_SLOP_PX = 8;
let _touchOrigin = null;
let _touchDragged = false;

document.addEventListener('touchstart', (event) => {
    _touchOrigin = event.touches.length === 1
        ? { x: event.touches[0].clientX, y: event.touches[0].clientY }
        : null;
    _touchDragged = false;
}, { passive: true, capture: true });

document.addEventListener('touchmove', (event) => {
    if (!_touchOrigin) return;
    const dx = event.touches[0].clientX - _touchOrigin.x;
    const dy = event.touches[0].clientY - _touchOrigin.y;
    if (Math.hypot(dx, dy) > _TAP_SLOP_PX) _touchDragged = true;
}, { passive: true, capture: true });

function _handleShellLinkClick(event) {
    if (event.defaultPrevented || event.button !== 0 || _isModifiedLinkClick(event)) return;
    if (_touchDragged) {
        _touchDragged = false;
        event.preventDefault();
        event.stopPropagation();
        return;
    }

    const anchor = event.target?.closest?.('a[href]');
    if (!anchor || anchor.origin !== window.location.origin || (anchor.target && anchor.target !== '_self')) return;
    if (anchor.hasAttribute('download')) return;
    if (event.target?.closest?.('.source-card-icon, [data-no-card-nav]')) return;

    const href = anchor.getAttribute('href');
    if (!href || href === '#' || href.startsWith('javascript:')) return;

    const pathname = window.SoulSyncURL?.strip(anchor.pathname) ?? anchor.pathname;
    const navPageId = anchor.matches('.nav-button[data-page]') ? anchor.getAttribute('data-page') : null;
    if (navPageId) {
        event.preventDefault();
        void navigateToPage(navPageId);
        return;
    }
    if (pathname.startsWith('/artist-detail/')) {
        _handleArtistDetailLinkClick(event, pathname, anchor);
    } else if (pathname.startsWith('/label-detail/')) {
        _handleLabelDetailLinkClick(event, pathname, anchor);
    }
}

function _handleArtistDetailLinkClick(event, pathname, anchor) {
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length < 3) return;
    const source = decodeURIComponent(parts[1] || '');
    const artistId = decodeURIComponent(parts.slice(2).join('/'));
    if (!source || !artistId) return;

    // Sources without an ID lookup need the name; album-grid links also carry
    // the album to open. Preserve both when handing a native link to the SPA.
    const params = new URLSearchParams(anchor.search);
    event.preventDefault();
    void navigateToPage('artist-detail', {
        artistId,
        artistSource: source,
        artistName: anchor.dataset.artistName || params.get('name') || '',
        focusAlbumId: params.get('album') || '',
    });
}

function _handleLabelDetailLinkClick(event, pathname, anchor) {
    const parts = pathname.split('/').filter(Boolean);
    if (parts.length < 2) return;
    const labelId = decodeURIComponent(parts.slice(1).join('/'));
    if (!labelId || typeof navigateToLabelDetail !== 'function') return;
    const name = new URLSearchParams(anchor.search).get('name') || null;
    event.preventDefault();
    navigateToLabelDetail(labelId, name);
}

function _isModifiedLinkClick(event) {
    return event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

// Click covers mouse, keyboard and touch. There is no second pointerdown
// navigation to suppress, and history traversal is handled only by the router.
document.addEventListener('click', _handleShellLinkClick, true);
window.dispatchEvent(new CustomEvent('ss:webui-shell-bridge-ready'));
