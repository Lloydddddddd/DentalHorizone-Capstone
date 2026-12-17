<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class PatientSetPasswordNotification extends Notification
{
    public function __construct(
        public string $token,
        public string $email,
    ) {}

    /**
     * @return array<int, string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $url = route('patient.password.reset', [
            'token' => $this->token,
            'email' => $this->email,
        ]);

        return (new MailMessage)
            ->subject('Set your Dental Horizone password')
            ->greeting('Hello!')
            ->line('Use the secure link below to set your portal password. This link is valid for 60 minutes.')
            ->line('If you did not request this, you can ignore this email — your account stays unchanged.')
            ->action('Set your password', $url);
    }
}
