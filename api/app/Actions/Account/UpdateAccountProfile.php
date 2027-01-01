<?php

namespace App\Actions\Account;

use App\Models\User;
use App\Services\Account\PendingEmailChange;
use App\Services\Account\ProfileAvatar;
use App\Services\Account\ProfileCover;
use Illuminate\Http\Request;

final class UpdateAccountProfile
{
    public function __construct(
        private readonly PendingEmailChange $pending,
        private readonly ProfileCover $covers,
        private readonly ProfileAvatar $avatars,
    ) {}

    /** @param array{name:string,username:string,email:string,cover?:array{template:string,image:?string,expected_revision:?string},avatar?:array{image:?string,expected_revision:?string}} $validated */
    public function execute(Request $request, User $user, array $validated): void
    {
        /** @var array{template:string,image:?string,expected_revision:?string}|null $cover */
        $cover = $validated['cover'] ?? null;
        $prepared = $cover === null ? null : $this->covers->prepare($cover['template'], $cover['image'], $cover['expected_revision']);
        /** @var array{image:?string,expected_revision:?string}|null $avatar */
        $avatar = $validated['avatar'] ?? null;
        $preparedAvatar = $avatar === null ? null : $this->avatars->prepare($avatar['image'], $avatar['expected_revision']);
        $this->pending->update($request, $user, $validated['name'], $validated['username'], $validated['email'], $prepared, $preparedAvatar);

    }
}
