<?php

namespace App\Services\Announcements;

use App\Support\Announcements\AnnouncementDraft;
use InvalidArgumentException;
use League\CommonMark\Environment\Environment;
use League\CommonMark\Extension\CommonMark\CommonMarkCoreExtension;
use League\CommonMark\Extension\CommonMark\Node\Block\HtmlBlock;
use League\CommonMark\Extension\CommonMark\Node\Inline\HtmlInline;
use League\CommonMark\Extension\CommonMark\Node\Inline\Image;
use League\CommonMark\Extension\CommonMark\Node\Inline\Link;
use League\CommonMark\Extension\Strikethrough\StrikethroughExtension;
use League\CommonMark\Node\Block\Document;
use League\CommonMark\Parser\MarkdownParser;

/** Storage validation only. Future read/render paths must reuse this bounded parser policy. */
final class AnnouncementMarkdown
{
    public static function validate(string $markdown): void
    {
        self::parse($markdown);
    }

    public static function parse(string $markdown): Document
    {
        if (! mb_check_encoding($markdown, 'UTF-8') || strlen($markdown) > AnnouncementDraft::MAX_BODY_BYTES
            || mb_strlen($markdown, 'UTF-8') > AnnouncementDraft::MAX_BODY_CHARACTERS) {
            throw new InvalidArgumentException('Invalid announcement text.');
        }

        $environment = new Environment([
            'html_input' => 'strip',
            'allow_unsafe_links' => false,
            'max_nesting_level' => 20,
            'max_delimiters_per_line' => 500,
        ]);
        $environment->addExtension(new CommonMarkCoreExtension);
        $environment->addExtension(new StrikethroughExtension);

        $document = (new MarkdownParser($environment))->parse($markdown);
        $walker = $document->walker();
        while (($event = $walker->next()) !== null) {
            if (! $event->isEntering()) {
                continue;
            }
            $node = $event->getNode();
            if ($node instanceof HtmlBlock || $node instanceof HtmlInline || $node instanceof Image) {
                throw new InvalidArgumentException('Announcement content supports text, not HTML or media.');
            }
            if ($node instanceof Link) {
                $url = $node->getUrl();
                $parts = parse_url($url);
                if ($parts === false || ! isset($parts['scheme'], $parts['host'])
                    || strtolower($parts['scheme']) !== 'https'
                    || $parts['host'] === '' || isset($parts['user']) || isset($parts['pass'])
                    || filter_var($url, FILTER_VALIDATE_URL) === false) {
                    throw new InvalidArgumentException('Announcement links must use an absolute HTTPS URL.');
                }
            }
        }

        return $document;
    }
}
