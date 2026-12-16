<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class PatientEmailChangeNotification extends Notification
{
    public function __construct(
        public string $token,
        public string $newEmail,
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
        return (new MailMessage)
            ->subject('Verify your new Dental Horizone email')
            ->greeting('Hello!')
            ->line('Confirm this address to finish changing the email you sign in with. This link is valid for 60 minutes.')
            ->line('Your sign-in email will not change until you confirm.')
            ->action('Verify new email', route('patient.profile.verifyEmail', $this->token))
            ->line('If you did not request this change, you can ignore this email.');
    }
}
