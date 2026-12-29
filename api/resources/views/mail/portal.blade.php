<!doctype html><html lang="{{ $locale }}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{{ $title }}</title><style>
@media screen and (min-width:480px){.outer-pad{padding:44px 16px!important}.content-pad{padding-left:32px!important;padding-right:32px!important}.brand-pad{padding:30px 32px 25px!important}.title{font-size:29px!important;line-height:120%!important}} @media (prefers-color-scheme:dark){.outer{background-color:#1D2026!important}.card{background-color:#292B31!important;border-color:#454952!important}.name,.title,.copy,.scope-title{color:#F4F5F7!important}.muted,.foot{color:#C2C7D0!important}.scope,.fallback{background-color:#333740!important;border-color:#48505D!important}.link{color:#B8D2F8!important}.cta{background-color:#F0F2F5!important;border-color:#F0F2F5!important}.cta-link{color:#22242A!important}}</style></head>
<body class="outer" style="margin:0;padding:0;background-color:#F3F2EE;color:#22242A;font-family:Arial,Helvetica,sans-serif;" bgcolor="#F3F2EE">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F3F2EE" class="outer" style="width:100%;background-color:#F3F2EE;border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;"><tr><td align="center" class="outer-pad" style="padding:18px 9px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" bgcolor="#FFFFFF" style="width:100%;max-width:560px;background-color:#FFFFFF;border:1px solid #DADDE2;border-radius:14px;border-collapse:separate;border-spacing:0;mso-table-lspace:0pt;mso-table-rspace:0pt;">
<tr><td class="brand-pad" style="padding:24px 20px 20px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr>
@if ($logoBytes !== null && isset($message))
<td width="31" height="31" valign="middle" style="width:31px;height:31px;"><img src="{{ $message->embedData($logoBytes, 'portal-logo.png', 'image/png') }}" alt="" width="31" height="31" style="display:block;width:31px;height:31px;border:0;"></td>
@endif
<td valign="middle" class="name" style="padding-left:{{ $logoBytes !== null && isset($message) ? 9 : 0 }}px;color:#22242A;font-family:Arial,Helvetica,sans-serif;font-weight:bold;font-size:17px;line-height:125%;">{{ $appName }}</td></tr></table></td></tr>
<tr><td class="content-pad" style="padding:0 20px;"><h1 class="title" style="margin:0;color:#22242A;font-weight:bold;font-family:Arial,Helvetica,sans-serif;font-size:25px;line-height:122%;word-wrap:break-word;letter-spacing:-.3px;">{{ $title }}</h1></td></tr>
<tr><td class="content-pad" style="padding:13px 20px 0;"><p class="copy" style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:153%;color:#394352;">{{ $body }}</p></td></tr>

@if ($action !== null && $actionUrl !== null)
<tr><td class="content-pad" style="padding:24px 20px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;"><tr><td align="center" bgcolor="#22242A" class="cta" style="background-color:#22242A;border:1px solid #22242A;border-radius:7px;padding:0 14px;mso-padding-alt:13px 14px;"><a class="cta-link" href="{{ $actionUrl }}" style="display:block;padding:13px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:133%;font-weight:bold;color:#FFFFFF;text-decoration:none;word-wrap:break-word;">{{ $action }}</a></td></tr></table></td></tr>
@endif

@if ($expiry !== null)
<tr><td class="content-pad" style="padding:12px 20px 0;"><p class="muted" style="margin:0;color:#646C78;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:150%;">{{ $expiry }}</p></td></tr>
@endif
<tr><td class="content-pad" style="padding:22px 20px {{ $actionUrl === null ? 30 : 24 }}px;"><p class="{{ $actionUrl === null ? 'copy' : 'muted' }} safe-copy" style="margin:0;color:{{ $actionUrl === null ? '#394352' : '#646C78' }};font-family:Arial,Helvetica,sans-serif;font-size:{{ $actionUrl === null ? 15 : 13 }}px;line-height:155%;{{ $actionUrl === null ? 'font-weight:bold;' : '' }}">{{ $guidance }}</p></td></tr>
@if ($actionUrl !== null)
<tr><td class="fallback content-pad" bgcolor="#F8F8FA" style="padding:16px 20px 19px;background-color:#F8F8FA;border-top:1px solid #E0E2E6;border-radius:0 0 13px 13px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;table-layout:fixed;border-collapse:collapse;"><tr><td style="word-wrap:break-word;overflow-wrap:anywhere;"><p class="muted" style="margin:0;color:#646C78;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:155%;">{{ $fallback }}</p><p style="margin:5px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:155%;word-break:break-all;overflow-wrap:anywhere;"><a href="{{ $actionUrl }}" class="link" style="color:#35507A;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">{{ $actionUrl }}</a></p></td></tr></table></td></tr>
@endif

</table>
<!--[if mso]></td></tr></table><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;border-collapse:collapse;"><tr><td class="foot" align="center" style="padding:19px 12px 0;color:#646C78;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:150%;">{{ $copyright }}</td></tr></table>
</td></tr></table></body></html>