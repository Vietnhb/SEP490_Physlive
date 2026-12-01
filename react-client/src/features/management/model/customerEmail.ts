/** One customer email thread in the manager inbox, and the unread summary shown in the header. */
export type InboxItem={id:string;schoolId:string;schoolName:string;recipient:string;subject:string;preview:string;status:string;actorName:string;createdAt:string;activityAt:string;replyCount:number;unreadCount:number;latestReplyId:string|null};
export type MailNotifications={unreadCount:number;items:InboxItem[]};
