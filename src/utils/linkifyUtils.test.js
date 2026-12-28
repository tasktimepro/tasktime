import { describe, it, expect } from 'vitest';
import React from 'react';
import { linkifyParts, linkifyNodes } from './linkifyUtils';

describe('linkifyUtils', () => {

    it('returns empty array for empty text', () => {

        expect(linkifyParts('')).toEqual([]);
        expect(linkifyParts(null)).toEqual([]);
    });

    it('returns text parts for plain text', () => {

        const result = linkifyParts('Hello');
        expect(result).toEqual([{ type: 'text', value: 'Hello' }]);
    });

    it('converts http links into link parts', () => {

        const result = linkifyParts('Visit https://example.com now');
        expect(result).toEqual([
            { type: 'text', value: 'Visit ' },
            { type: 'link', value: 'https://example.com', href: 'https://example.com' },
            { type: 'text', value: ' now' }
        ]);
    });

    it('preserves uppercase HTTP and HTTPS protocols without prepending https://', () => {

        const result = linkifyParts('See HTTP://EXAMPLE.COM and HTTPS://EXAMPLE.ORG');
        expect(result).toEqual([
            { type: 'text', value: 'See ' },
            { type: 'link', value: 'HTTP://EXAMPLE.COM', href: 'HTTP://EXAMPLE.COM' },
            { type: 'text', value: ' and ' },
            { type: 'link', value: 'HTTPS://EXAMPLE.ORG', href: 'HTTPS://EXAMPLE.ORG' },
        ]);
    });

    it('adds https protocol for www links', () => {

        const result = linkifyParts('Go to www.example.com');
        expect(result).toEqual([
            { type: 'text', value: 'Go to ' },
            { type: 'link', value: 'www.example.com', href: 'https://www.example.com' }
        ]);
    });

    it('creates React nodes with createElement', () => {

        const result = linkifyNodes('See https://example.com', React.createElement);
        expect(result).toHaveLength(2);
        expect(result?.[0]?.type).toBe('span');
        expect(result?.[1]?.type).toBe('a');
        expect(result?.[1]?.props.href).toBe('https://example.com');
    });

    it('appends additional classes to default link classes', () => {

        const result = linkifyNodes('See https://example.com', React.createElement, {
            linkAdditionalClassName: 'break-all'
        });

        expect(result?.[1]?.props.className).toContain('status-info-text-strong');
        expect(result?.[1]?.props.className).toContain('hover:underline');
        expect(result?.[1]?.props.className).toContain('break-all');
    });
});
