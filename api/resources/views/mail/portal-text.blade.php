{!! $appName !!}

{!! $title !!}

{!! $body !!}

@if ($action !== null && $actionUrl !== null)
{!! $action !!}: {!! $actionUrl !!}

@endif
@if ($expiry !== null)
{!! $expiry !!}

@endif
{!! $guidance !!}

{!! $copyright !!}
