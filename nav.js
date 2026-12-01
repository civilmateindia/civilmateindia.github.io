/**
 * CivilMate - Universal Navigation, Shared Chrome & Mobile Header Handler
 * Single source of truth for header, footer, active states, and mobile drawer.
 */

function toggleMobileNav() {
    const navLinks = document.getElementById('navLinks') || document.querySelector('.nav-links');
    const menuBtn = document.getElementById('mobileMenuBtn') || document.querySelector('.mobile-menu-btn');
    if (!navLinks) return;

    const isOpen = navLinks.classList.toggle('active');
    if (menuBtn) {
        menuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        const icon = menuBtn.querySelector('.material-icons');
        if (icon) {
            icon.textContent = isOpen ? 'close' : 'menu';
        }
    }
}

function toggleMobileDropdown(e) {
    if (window.innerWidth <= 768) {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        const dropdown = (e && e.currentTarget) ? e.currentTarget.closest('.dropdown') : document.querySelector('.dropdown');
        if (dropdown) {
            dropdown.classList.toggle('mobile-open');
        }
    }
}

function renderCivilMateChrome() {
    const page = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const isActive = (target) => page === target ? ' style="color: var(--google-blue); font-weight: 600;"' : '';

    const headerEl = document.querySelector('body > header');
    if (headerEl) {
        headerEl.innerHTML = `
            <div class="logo">
                <img src="logo.jpg" alt="CivilMate Logo" width="32" height="32" style="border-radius:4px;">
                <a href="index.html" style="color: inherit;">CivilMate</a>
            </div>
            <button class="mobile-menu-btn" id="mobileMenuBtn" aria-label="Toggle navigation menu" onclick="toggleMobileNav()">
                <span class="material-icons">menu</span>
            </button>
            <div class="nav-links" id="navLinks">
                <div class="dropdown">
                    <a href="javascript:void(0)" onclick="toggleMobileDropdown(event)">Tools &#9662;</a>
                    <div class="dropdown-content">
                        <div class="dropdown-group">CivilMate Suite</div>
                        <a href="index.html#ecosystem">Sheets Add-On &amp; Extension</a>
                        <a href="index.html#tools-suite">Engineering Calculators</a>
                        <a href="rough-cost.html"${isActive('rough-cost.html')}>Rough Cost Estimate (Free)</a>
                        <a href="letter.html"${isActive('letter.html')}>Official Letter Builder</a>
                        <div class="dropdown-divider"></div>
                        <div class="dropdown-group">Legal</div>
                        <a href="addon-privacy.html"${isActive('addon-privacy.html')}>Add-on Privacy Policy</a>
                        <a href="addon-terms.html"${isActive('addon-terms.html')}>Add-on Terms of Service</a>
                        <a href="extension-privacy.html"${isActive('extension-privacy.html')}>Extension Privacy Policy</a>
                    </div>
                </div>
                <a href="hsr-rates.html"${isActive('hsr-rates.html')}>HSR Rates</a>
                <a href="documents.html"${isActive('documents.html')}>Documents</a>
                <a href="live-tenders.html"${isActive('live-tenders.html')}>Live Tenders</a>
                <a href="faq.html"${isActive('faq.html')}>FAQ</a>
                <a href="portal.html" class="nav-portal-btn" style="background: var(--google-blue); color: white; padding: 6px 14px; border-radius: 4px; font-weight: 500; font-size: 13px; display: inline-flex; align-items: center; gap: 4px;">
                    <span class="material-icons" style="font-size: 16px;">dashboard</span>
                    Open Portal
                </a>
            </div>
        `;
    }

    const footerEl = document.querySelector('body > footer');
    if (footerEl) {
        footerEl.innerHTML = `
            <div>&copy; 2026 CivilMate. All rights reserved.</div>
            <div class="footer-links">
                <a href="addon-privacy.html">Add-on Privacy Policy</a>
                <a href="addon-terms.html">Add-on Terms of Service</a>
                <a href="extension-privacy.html">Extension Privacy Policy</a>
            </div>
        `;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    renderCivilMateChrome();

    const menuBtn = document.getElementById('mobileMenuBtn') || document.querySelector('.mobile-menu-btn');
    const navLinks = document.getElementById('navLinks') || document.querySelector('.nav-links');

    if (menuBtn && !menuBtn.getAttribute('onclick')) {
        menuBtn.addEventListener('click', toggleMobileNav);
    }

    if (navLinks) {
        navLinks.querySelectorAll('a').forEach(link => {
            if (!link.parentElement.classList.contains('dropdown') || link.parentElement.classList.contains('dropdown-content')) {
                link.addEventListener('click', () => {
                    if (window.innerWidth <= 768 && navLinks.classList.contains('active')) {
                        toggleMobileNav();
                    }
                });
            }
        });
    }

    document.addEventListener('click', (e) => {
        const activeNav = document.getElementById('navLinks') || document.querySelector('.nav-links');
        const activeBtn = document.getElementById('mobileMenuBtn') || document.querySelector('.mobile-menu-btn');
        if (window.innerWidth <= 768 && activeNav && activeNav.classList.contains('active')) {
            const isClickInsideNav = activeNav.contains(e.target);
            const isClickOnToggle = activeBtn && activeBtn.contains(e.target);
            if (!isClickInsideNav && !isClickOnToggle) {
                toggleMobileNav();
            }
        }
    });

    window.addEventListener('resize', () => {
        const activeNav = document.getElementById('navLinks') || document.querySelector('.nav-links');
        const activeBtn = document.getElementById('mobileMenuBtn') || document.querySelector('.mobile-menu-btn');
        if (window.innerWidth > 768 && activeNav && activeNav.classList.contains('active')) {
            activeNav.classList.remove('active');
            if (activeBtn) {
                const icon = activeBtn.querySelector('.material-icons');
                if (icon) icon.textContent = 'menu';
            }
        }
    });
});
