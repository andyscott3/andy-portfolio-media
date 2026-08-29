'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { MouseEvent, MutableRefObject, ReactNode } from 'react'
import { useEffect, useRef, useState } from 'react'

import ContactContent from '@/components/contact-content'
import CollectionLink from '@/components/collection-link'
import type { ContactContentData } from '@/components/contact-content'
import { readMotionDuration } from '@/lib/motion'

export type SiteNavigationItem = {
  href: string
  label: string
  openInNewTab: boolean
}

export type SiteContact = ContactContentData

function StrokeLink({
  active = false,
  ariaCurrent,
  children,
  className,
  externalRef,
  href,
  onClick,
  rel,
  target,
}: {
  active?: boolean
  ariaCurrent?: 'page'
  children: ReactNode
  className?: string
  externalRef?: MutableRefObject<HTMLAnchorElement | null>
  href: string
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
  rel?: string
  target?: string
}) {
  const linkRef = useRef<HTMLAnchorElement>(null)
  const strokeRafRef = useRef<number | null>(null)

  useEffect(() => {
    const link = linkRef.current
    if (link) link.style.webkitTextStrokeWidth = active ? '0.9px' : '0px'
    return () => {
      if (strokeRafRef.current) cancelAnimationFrame(strokeRafRef.current)
    }
  }, [active])

  function animateStroke(targetWidth: number) {
    const link = linkRef.current
    if (!link) return
    if (strokeRafRef.current) cancelAnimationFrame(strokeRafRef.current)
    const start = parseFloat(link.style.webkitTextStrokeWidth || '0') || 0
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches
    const duration = reducedMotion
      ? 0
      : readMotionDuration('--motion-hover-duration', 1000)
    let startTime: number | null = null

    function step(timestamp: number) {
      if (startTime === null) startTime = timestamp
      const progress = duration === 0
        ? 1
        : Math.min(1, (timestamp - startTime) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      link!.style.webkitTextStrokeWidth =
        `${start + (targetWidth - start) * eased}px`
      strokeRafRef.current =
        progress < 1 ? requestAnimationFrame(step) : null
    }

    strokeRafRef.current = requestAnimationFrame(step)
  }

  return (
    <Link
      aria-current={ariaCurrent}
      className={className}
      href={href}
      onClick={onClick}
      onMouseEnter={() => animateStroke(0.9)}
      onMouseLeave={() => animateStroke(active ? 0.9 : 0)}
      ref={(node) => {
        linkRef.current = node
        if (externalRef) externalRef.current = node
      }}
      rel={rel}
      target={target}
    >
      {children}
    </Link>
  )
}

export default function SiteChrome({
  children,
  contact,
  navigation,
  siteName,
}: {
  children: React.ReactNode
  contact: SiteContact
  navigation: SiteNavigationItem[]
  siteName: string
}) {
  const pathname = usePathname()
  const [contactOpen, setContactOpen] = useState(false)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const contactTriggerRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    document.body.classList.toggle('contact-is-open', contactOpen)
    document.body.style.overflow = contactOpen ? 'hidden' : ''

    if (contactOpen) closeButtonRef.current?.focus()

    return () => {
      document.body.classList.remove('contact-is-open')
      document.body.style.overflow = ''
    }
  }, [contactOpen])

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !contactOpen) return
      setContactOpen(false)
      contactTriggerRef.current?.focus()
    }

    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [contactOpen])

  function closeContact() {
    setContactOpen(false)
    contactTriggerRef.current?.focus()
  }

  return (
    <>
      <header className="site-header">
        <nav aria-label="Sections" className="site-header__navigation">
          {navigation.map((item, index) => {
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
            return (
              <span key={`${item.label}-${item.href}`}>
                {index > 0 ? <span aria-hidden="true" className="nav-separator">, {'\u00a0'}</span> : null}
                <StrokeLink
                  active={active}
                  ariaCurrent={active ? 'page' : undefined}
                  className={active ? 'is-active' : undefined}
                  href={item.href}
                  onClick={() => setContactOpen(false)}
                  rel={item.openInNewTab ? 'noopener noreferrer' : undefined}
                  target={item.openInNewTab ? '_blank' : undefined}
                >
                  {item.label}
                </StrokeLink>
              </span>
            )
          })}
        </nav>

        <StrokeLink className="site-header__logo" href="/" onClick={() => setContactOpen(false)}>
          {siteName}
        </StrokeLink>

        <StrokeLink
          className="site-header__contact"
          externalRef={contactTriggerRef}
          href="/contact"
          onClick={(event) => {
            if (pathname === '/contact') return
            event.preventDefault()
            setContactOpen(true)
          }}
        >
          Contact
        </StrokeLink>
      </header>

      <main>{children}</main>

      <CollectionLink />

      <div
        aria-hidden={!contactOpen}
        className={`contact-overlay${contactOpen ? ' is-open' : ''}`}
        onMouseDown={(event) => {
          if (event.currentTarget === event.target) closeContact()
        }}
      >
        <section
          aria-labelledby="contact-title-overlay"
          aria-modal="true"
          className="contact-overlay__panel"
          role="dialog"
        >
          <button
            aria-label="Close contact information"
            className="contact-overlay__close"
            onClick={closeContact}
            ref={closeButtonRef}
            type="button"
          >
            <span aria-hidden="true">&times;</span>
          </button>

          <ContactContent contact={contact} titleId="contact-title-overlay" variant="overlay" />
        </section>
      </div>
    </>
  )
}
