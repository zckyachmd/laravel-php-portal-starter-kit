<?php

namespace App\Console\Commands;

use App\Support\Installation\ProductProfile;
use FilesystemIterator;
use Illuminate\Console\Command;
use Illuminate\Support\Str;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use RuntimeException;
use Throwable;

final class ConfigureProduct extends Command
{
    protected $signature = 'product:configure
        {--derive : Explicitly create a new product identity from the starter template}
        {--teams-mode= : single_workspace or team_workspace}
        {--product-id= : Explicit canonical product UUID (otherwise generated when deriving)}';

    protected $description = 'Derive a new product offline from a fresh Starter Kit source checkout.';

    public function handle(): int
    {
        try {
            $this->requireFreshCheckout();
            throw_if($this->exists(base_path('product.json')), RuntimeException::class, 'A product manifest already exists. Its identity cannot be regenerated or overwritten.');
            $current = ProductProfile::template(base_path('product.example.json'));
            throw_unless(config('product') === null, RuntimeException::class, 'Product configuration is stale. Restart before deriving.');
            $derive = $this->option('derive') === true;
            $mode = $this->option('teams-mode');
            $id = $this->option('product-id');
            if (! $derive && $mode === null && $id === null && $this->input->isInteractive()) {
                $workspace = $this->choice('Choose the product workspace mode', ['Team workspace (Teams enabled)', 'Single workspace (no Teams)'], 0);
                $mode = $workspace === 'Team workspace (Teams enabled)' ? 'team_workspace' : 'single_workspace';
                $derive = true;
            }
            throw_unless($derive, RuntimeException::class, 'Deriving a product requires explicit confirmation. Run product:configure interactively or supply --derive.');
            $next = ProductProfile::parse(json_encode([...$current, 'product_id' => $id ?? (string) Str::uuid(), 'teams_mode' => $mode ?? $current['teams_mode']], JSON_THROW_ON_ERROR));
            throw_unless($next['product_id'] !== ProductProfile::TEMPLATE_PRODUCT_ID, RuntimeException::class, 'Deriving a product requires a distinct product UUID.');
            $this->info('Workspace: '.$next['teams_mode']);
            $this->info('Product ID: '.$next['product_id']);
            if (! $this->confirm('Replace the starter manifest for this new derivative?', false)) {
                throw new RuntimeException('Product configuration cancelled.');
            }
            $this->write($current, $next);
            $this->info('Product manifest configured. Commit product.json before creating environment files or installing.');
        } catch (RuntimeException $exception) {
            $this->error($exception::class === RuntimeException::class ? $exception->getMessage() : 'Product configuration failed. Verify the fresh source checkout.');

            return self::FAILURE;
        } catch (Throwable) {
            $this->error('Product configuration failed. Verify the fresh source checkout.');

            return self::FAILURE;
        }

        return self::SUCCESS;
    }

    private function requireFreshCheckout(): void
    {
        $api = base_path();
        $root = dirname($api);
        // Production defaults before .env exists; the source layout, not APP_ENV, distinguishes this operation.
        throw_unless(basename($api) === 'api' && ! is_link($api) && ! is_link($root.'/.git')
            && (is_file($root.'/.git') || is_file($root.'/.git/HEAD'))
            && is_file($root.'/Makefile') && is_file($api.'/composer.json'), RuntimeException::class, 'Product configuration is available only in a fresh Starter Kit source checkout.');
        throw_if(app()->configurationIsCached() || $this->exists($api.'/bootstrap/cache/config.php'), RuntimeException::class, 'Use an uncached fresh source checkout to derive a product.');
        $blocked = [$root.'/.docker', $root.'/.local', $root.'/docker/tls', $api.'/public/storage'];
        foreach ($blocked as $path) {
            throw_if($this->exists($path), RuntimeException::class, 'Local installation artifacts exist. Derive from a fresh source checkout.');
        }
        foreach ([$root, $api, $root.'/web', $root.'/docker', $root.'/docker/dev', $root.'/docker/production'] as $directory) {
            foreach ($this->matches($directory, '.env*') as $path) {
                throw_unless(str_ends_with($path, '.example'), RuntimeException::class, 'Local environment files exist. Derive before creating any environment configuration.');
            }
            throw_if($this->exists($directory.'/.env'), RuntimeException::class, 'Local environment files exist. Derive before creating any environment configuration.');
        }
        foreach ([$root, $api, $api.'/database', $api.'/storage'] as $directory) {
            foreach (['*.sqlite*', '*.db', '*.db-*', '*.key', '*.pem'] as $pattern) {
                throw_if($this->matches($directory, $pattern) !== [], RuntimeException::class, 'Local database or key artifacts exist. Derive from a fresh source checkout.');
            }
        }
        foreach ([$api.'/storage/app', $api.'/storage/framework/sessions', $api.'/storage/framework/cache', $api.'/storage/framework/views'] as $directory) {
            throw_if(is_link($directory), RuntimeException::class, 'Local storage artifacts exist. Derive from a fresh source checkout.');
            if (! is_dir($directory)) {
                continue;
            }
            $entries = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($directory, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::SELF_FIRST);
            foreach ($entries as $entry) {
                throw_if($entry->isLink() || (! $entry->isDir() && $entry->getFilename() !== '.gitignore'), RuntimeException::class, 'Local storage artifacts exist. Derive from a fresh source checkout.');
            }
        }
    }

    /** @return list<string> */
    private function matches(string $directory, string $pattern): array
    {
        if (! $this->exists($directory)) {
            return [];
        }
        throw_unless(is_dir($directory) && ! is_link($directory) && is_readable($directory), RuntimeException::class, 'Cannot verify the local source checkout.');
        $paths = glob($directory.'/'.$pattern);
        throw_unless(is_array($paths), RuntimeException::class, 'Cannot verify the local source checkout.');

        return $paths;
    }

    private function exists(string $path): bool
    {
        return file_exists($path) || is_link($path);
    }

    /** @param array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} $current @param array{manifest_version:1,product_id:string,teams_mode:string,schema_contract:int} $next */
    private function write(array $current, array $next): void
    {
        $path = base_path('product.json');
        $template = base_path('product.example.json');
        $lock = @fopen($template, 'rb');
        throw_unless(is_resource($lock), RuntimeException::class, 'Cannot lock product manifest.');
        $temporary = null;
        try {
            throw_unless(flock($lock, LOCK_EX) && ! is_link($template) && ! $this->exists($path) && ProductProfile::template($template) === $current, RuntimeException::class, 'Product manifest changed; retry the reviewed configuration.');
            $this->requireFreshCheckout();
            $encoded = json_encode($next, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR)."\n";
            $temporary = tempnam(dirname($path), '.product-');
            throw_unless(is_string($temporary) && dirname($temporary) === dirname($path), RuntimeException::class, 'Cannot prepare product manifest.');
            throw_unless(file_put_contents($temporary, $encoded) === strlen($encoded) && chmod($temporary, 0644) && ProductProfile::readConfigured($temporary) === $next && link($temporary, $path), RuntimeException::class, 'Cannot atomically update product manifest.');
            // Linking commits the complete file atomically only if the destination is absent.
        } finally {
            if (is_string($temporary)) {
                @unlink($temporary);
            }
            fclose($lock);
        }
    }
}
