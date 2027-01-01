<?php

namespace App\Services\Settings;

use App\Settings\ApplicationAppearanceSettings;

/**
 * @phpstan-type Colors array{main:?string,background:?string,text:?string,borders:?string}
 * @phpstan-type Palette array{template:string,light:Colors,dark:Colors}
 */
final class AppearancePalette
{
    public const TEMPLATES = ['portal', 'neutral', 'stone', 'zinc', 'mauve', 'olive', 'mist', 'taupe'];

    private const FIELDS = ['main', 'background', 'text', 'borders'];

    /** @return Palette */
    public static function defaults(): array
    {
        $colors = ['main' => null, 'background' => null, 'text' => null, 'borders' => null];

        return ['template' => 'portal', 'light' => $colors, 'dark' => $colors];
    }

    /** @return Palette */
    public static function fromSettings(ApplicationAppearanceSettings $settings): array
    {
        return [
            'template' => $settings->template,
            'light' => ['main' => $settings->light_main, 'background' => $settings->light_background, 'text' => $settings->light_text, 'borders' => $settings->light_borders],
            'dark' => ['main' => $settings->dark_main, 'background' => $settings->dark_background, 'text' => $settings->dark_text, 'borders' => $settings->dark_borders],
        ];
    }

    /** @param Palette $palette @return array<string, string|null> */
    public static function properties(array $palette): array
    {
        $values = ['template' => $palette['template']];
        foreach (['light', 'dark'] as $mode) {
            foreach (self::FIELDS as $field) {
                $values[$mode.'_'.$field] = $palette[$mode][$field];
            }
        }

        return $values;
    }

    /** @return Palette|null */
    public static function normalize(mixed $value): ?array
    {
        if (! is_array($value) || count($value) !== 3 || ! is_string($value['template'] ?? null) || ! in_array($value['template'], self::TEMPLATES, true)) {
            return null;
        }
        $palette = self::defaults();
        $palette['template'] = $value['template'];
        foreach (['light', 'dark'] as $mode) {
            $colors = $value[$mode] ?? null;
            if (! is_array($colors) || count($colors) !== count(self::FIELDS)) {
                return null;
            }
            foreach (self::FIELDS as $field) {
                if (! array_key_exists($field, $colors)) {
                    return null;
                }
                $color = $colors[$field];
                if ($color !== null && (! is_string($color) || preg_match('/^#[0-9a-fA-F]{6}$/D', $color) !== 1)) {
                    return null;
                }
                $palette[$mode][$field] = $color === null ? null : strtoupper($color);
            }
            if (! self::readable($palette['template'], $mode, $palette[$mode])) {
                return null;
            }
        }

        return $palette;
    }

    /** @param Colors $colors */
    private static function readable(string $template, string $mode, array $colors): bool
    {
        $base = self::base($template, $mode);
        $background = $colors['background'] ?? $base['background'];
        $text = $colors['text'] ?? $base['foreground'];
        $card = $colors['background'] ?? $base['card'];
        if ($colors['background'] !== null) {
            $statusColors = $mode === 'light' ? ['#166534', '#92400E', '#B91C1C'] : ['#86EFAC', '#FCD34D', '#F87171'];
            foreach ($statusColors as $status) {
                if (self::contrast($background, $status) < 4.5) {
                    return false;
                }
            }
        }
        if (self::contrast($background, $text) < 4.5 || self::contrast($card, $text) < 4.5) {
            return false;
        }
        // The primary label is derived from black/white; custom main color must also be
        // readable when used for both links and interactive focus outlines.
        if ($colors['main'] !== null && (self::contrast($colors['main'], $background) < 4.5 || self::contrast($colors['main'], $card) < 4.5)) {
            return false;
        }

        return $colors['borders'] === null || (self::contrast($colors['borders'], $background) >= 3 && self::contrast($colors['borders'], $card) >= 3);
    }

    /** @return array{background:string,foreground:string,card:string} */
    private static function base(string $template, string $mode): array
    {
        if ($template === 'portal') {
            return $mode === 'light'
                ? ['background' => '#F3F2EE', 'foreground' => '#18181B', 'card' => '#FFFFFF']
                : ['background' => '#0B0C0E', 'foreground' => '#FAFAFA', 'card' => '#141518'];
        }
        $raw = file_get_contents(resource_path('palettes/shadcn.json'));
        throw_unless(is_string($raw), \LogicException::class, 'Appearance templates are unavailable.');
        $data = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);

        $hex = $data[$template][$mode]['hex'] ?? null;
        throw_unless(is_array($hex) && is_string($hex['background'] ?? null) && is_string($hex['foreground'] ?? null) && is_string($hex['card'] ?? null), \LogicException::class, 'Appearance template is unavailable.');

        return ['background' => $hex['background'], 'foreground' => $hex['foreground'], 'card' => $hex['card']];
    }

    public static function contrast(string $a, string $b): float
    {
        $luminance = static function (string $hex): float {
            $channels = [hexdec(substr($hex, 1, 2)), hexdec(substr($hex, 3, 2)), hexdec(substr($hex, 5, 2))];
            $linear = array_map(static function (int|float $channel): float {
                $value = $channel / 255;

                return $value <= 0.04045 ? $value / 12.92 : (($value + 0.055) / 1.055) ** 2.4;
            }, $channels);

            return 0.2126 * $linear[0] + 0.7152 * $linear[1] + 0.0722 * $linear[2];
        };
        $one = $luminance($a);
        $two = $luminance($b);

        return (max($one, $two) + 0.05) / (min($one, $two) + 0.05);
    }
}
