<?php

test('the API does not serve a competing HTML root', function () {
    $this->get('/')->assertNotFound();
});
