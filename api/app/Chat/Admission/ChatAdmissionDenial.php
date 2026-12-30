<?php

namespace App\Chat\Admission;

enum ChatAdmissionDenial: string
{
    case Unavailable = 'unavailable';
    case ScopeDenied = 'scope_denied';
    case ContinuityUnproven = 'continuity_unproven';
    case StaleEpoch = 'stale_epoch';
    case ReadmissionNotNeeded = 'readmission_not_needed';
    case InvalidWindow = 'invalid_window';
}
