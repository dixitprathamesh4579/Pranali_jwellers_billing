import React, {
    useCallback,
    useEffect,
    useState,
    useRef
} from "react";

import { apiFetch } from "../utils/api.js";
import ConfirmDialog from "../components/ui/ConfirmDialog.jsx";
import { useToast } from "../components/ui/toastContext.js";
import "./WhatsAppChats.css";

const formatTime = (date) => {
    if (!date) return "";

    const messageDate = new Date(date);

    if (isNaN(messageDate.getTime())) return "";

    return messageDate.toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit"
    });
};

const getWindowRemaining = (expiresAt) => {
    if (!expiresAt) return "";

    const remaining = new Date(expiresAt).getTime() - Date.now();

    if (remaining <= 0) return "Expired";

    const hours = Math.floor(remaining / (1000 * 60 * 60));
    const minutes = Math.floor(
        (remaining % (1000 * 60 * 60)) / (1000 * 60)
    );

    return `${hours}h ${minutes}m remaining`;
};
// ==========================================
// AUTHENTICATED MEDIA RENDERER
// ==========================================

const WhatsAppMedia = ({ message }) => {
    const [mediaUrl, setMediaUrl] = useState("");
    const [mediaError, setMediaError] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let objectUrl = null;
        let cancelled = false;

        const loadMedia = async () => {
            try {
                setLoading(true);
                setMediaError(false);

                const response = await apiFetch(
                    `/whatsapp/media/${message.id}`
                );

                if (!response.ok) {
                    throw new Error("Unable to load media.");
                }

                const blob = await response.blob();

                objectUrl = URL.createObjectURL(blob);

                if (!cancelled) {
                    setMediaUrl(objectUrl);
                    setLoading(false);
                }

            } catch (error) {
                console.error("WhatsApp media loading error:", error);

                if (!cancelled) {
                    setMediaError(true);
                    setLoading(false);
                }
            }
        };

        if (message.media_id) {
            loadMedia();
        } else {
            setLoading(false);
        }

        return () => {
            cancelled = true;

            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        };
    }, [message.id, message.media_id]);

    if (loading) {
        return (
            <div className="whatsapp-media-loading">
                Loading attachment...
            </div>
        );
    }

    if (mediaError || !mediaUrl) {
        return (
            <div className="whatsapp-media-error">
                Unable to load attachment.
            </div>
        );
    }

    const mimeType = String(
        message.media_mime_type || ""
    ).toLowerCase();

    const isImage = mimeType.startsWith("image/");
    const isVideo = mimeType.startsWith("video/");
    const isPDF = mimeType === "application/pdf";

    if (isImage) {
        return (
            <a
                href={mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="whatsapp-image-link"
            >
                <img
                    src={mediaUrl}
                    alt={message.media_filename || "WhatsApp image"}
                    className="whatsapp-chat-image"
                />
            </a>
        );
    }

    if (isVideo) {
        return (
            <video
                src={mediaUrl}
                controls
                preload="metadata"
                className="whatsapp-chat-video"
            >
                Your browser does not support video playback.
            </video>
        );
    }

    if (isPDF) {
        return (
            <div className="whatsapp-chat-document">
                <div className="whatsapp-document-icon">
                    📄
                </div>

                <div className="whatsapp-document-info">
                    <strong>
                        {message.media_filename || "PDF Document"}
                    </strong>

                    <small>PDF Document</small>
                </div>

                <a
                    href={mediaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="whatsapp-document-open"
                >
                    Open
                </a>
            </div>
        );
    }

    return (
        <div className="whatsapp-chat-document">
            <div className="whatsapp-document-icon">
                📎
            </div>

            <div className="whatsapp-document-info">
                <strong>
                    {message.media_filename || "Attachment"}
                </strong>
            </div>

            <a
                href={mediaUrl}
                download={message.media_filename || "attachment"}
                className="whatsapp-document-open"
            >
                Download
            </a>
        </div>
    );
};


// ==========================================
// MAIN WHATSAPP CHATS COMPONENT
// ==========================================

const WhatsAppChats = () => {

    const toast = useToast();
    const [conversations, setConversations] = useState([]);
    const [selectedConversation, setSelectedConversation] = useState(null);
    const [messages, setMessages] = useState([]);

    const [loadingConversations, setLoadingConversations] = useState(true);
    const [loadingMessages, setLoadingMessages] = useState(false);

    const [error, setError] = useState("");

    const [messageInput, setMessageInput] = useState("");
    const [sendingMessage, setSendingMessage] = useState(false);
    const [sendError, setSendError] = useState("");

    // Media states
    const [selectedFile, setSelectedFile] = useState(null);
    const [sendingMedia, setSendingMedia] = useState(false);
    const fileInputRef = useRef(null);

    // New Chat states
    const [showNewChatModal, setShowNewChatModal] = useState(false);
    const [newChatPhone, setNewChatPhone] = useState("");
    const [newChatName, setNewChatName] = useState("");
    const [creatingChat, setCreatingChat] = useState(false);
    const [newChatError, setNewChatError] = useState("");

    // Delete states
    const [activeDeleteConversation, setActiveDeleteConversation] =
        useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deletingConversation, setDeletingConversation] = useState(false);
    const [deleteConversationError, setDeleteConversationError] = useState("");

    const longPressTimer = useRef(null);
    const longPressTriggered = useRef(false);


    // ==========================================
    // FETCH CONVERSATIONS
    // ==========================================

    const fetchConversations = useCallback(async () => {
        try {
            const response = await apiFetch("/whatsapp/conversations");

            if (!response.ok) {
                throw new Error("Failed to fetch conversations.");
            }

            const data = await response.json();

            setConversations(data.conversations || []);

        } catch (err) {
            setError(err.message || "Unable to load conversations.");
        } finally {
            setLoadingConversations(false);
        }
    }, []);


    // ==========================================
    // MARK CONVERSATION AS READ
    // ==========================================

    const markAsRead = async (conversationId) => {
        try {
            const response = await apiFetch(
                `/whatsapp/conversations/${conversationId}/read`,
                {
                    method: "PATCH"
                }
            );

            if (!response.ok) {
                throw new Error("Failed to mark conversation as read.");
            }

            setConversations((previous) =>
                previous.map((conversation) =>
                    conversation.id === conversationId
                        ? { ...conversation, unread_count: 0 }
                        : conversation
                )
            );

        } catch (err) {
            console.error("Mark as read error:", err);
        }
    };


    // ==========================================
    // FETCH CONVERSATION MESSAGES
    // ==========================================

    const fetchMessages = useCallback(async (conversationId) => {
        if (!conversationId) return;

        try {
            const response = await apiFetch(
                `/whatsapp/conversations/${conversationId}/messages`
            );

            if (!response.ok) {
                throw new Error("Failed to fetch messages.");
            }

            const data = await response.json();

            console.log("Conversation data:", data.conversation);

            setSelectedConversation(previous => {
                if (!previous || previous.id !== conversationId) {
                    return previous;
                }

                return {
                    ...previous,
                    ...data.conversation
                };
            });

            setMessages(data.messages || []);

        } catch (err) {
            console.error("Message fetch error:", err);
        } finally {
            setLoadingMessages(false);
        }
    }, []);

    // ==========================================
    // SELECT CONVERSATION
    // ==========================================

    const handleSelectConversation = async (conversation) => {
        setSelectedConversation(conversation);
        setMessages([]);
        setSelectedFile(null);
        setMessageInput("");
        setSendError("");
        setLoadingMessages(true);

        await markAsRead(conversation.id);
        await fetchMessages(conversation.id);
    };


    // ==========================================
    // INITIAL FETCH AND AUTO REFRESH
    // ==========================================

    useEffect(() => {
        fetchConversations();

        const interval = setInterval(() => {
            fetchConversations();
        }, 5000);

        return () => clearInterval(interval);
    }, [fetchConversations]);


    // ==========================================
    // REFRESH SELECTED MESSAGES
    // ==========================================

    useEffect(() => {
        if (!selectedConversation?.id) return;

        const interval = setInterval(() => {
            fetchMessages(selectedConversation.id);
        }, 5000);

        return () => clearInterval(interval);
    }, [selectedConversation?.id, fetchMessages]);


    // ==========================================
    // CLEANUP LONG PRESS TIMER
    // ==========================================

    useEffect(() => {
        return () => {
            clearTimeout(longPressTimer.current);
        };
    }, []);


    // ==========================================
    // SEND TEXT MESSAGE
    // ==========================================

    const handleSendMessage = async () => {
        const message = messageInput.trim();

        if (!message || !selectedConversation || sendingMessage) {
            return;
        }

        setSendingMessage(true);
        setSendError("");

        try {
            const response = await apiFetch(
                `/whatsapp/conversations/${selectedConversation.id}/messages`,
                {
                    method: "POST",
                    body: JSON.stringify({ message })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Failed to send message."
                );
            }

            setMessageInput("");

            if (data.sentMessage) {
                setMessages(previous => [
                    ...previous,
                    data.sentMessage
                ]);
            }

            await fetchConversations();
            await fetchMessages(selectedConversation.id);

        } catch (error) {
            setSendError(error.message || "Unable to send message.");
        } finally {
            setSendingMessage(false);
        }
    };


    // ==========================================
    // SELECT MEDIA FILE
    // ==========================================

    const handleFileSelect = (event) => {
        const file = event.target.files?.[0];

        if (!file) return;

        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "video/mp4",
            "video/3gpp",
            "application/pdf"
        ];

        if (!allowedTypes.includes(file.type)) {
            setSendError(
                "Only JPG, PNG, MP4, 3GP and PDF files are supported."
            );

            event.target.value = "";
            return;
        }

        if (file.size > 16 * 1024 * 1024) {
            setSendError("File size cannot exceed 16 MB.");

            event.target.value = "";
            return;
        }

        setSendError("");
        setSelectedFile(file);
    };


    // ==========================================
    // SEND MEDIA MESSAGE
    // ==========================================

    const handleSendMedia = async () => {

        if (
            !selectedFile ||
            !selectedConversation ||
            sendingMedia
        ) {
            return;
        }

        setSendingMedia(true);
        setSendError("");

        try {

            const formData = new FormData();

            formData.append("media", selectedFile);

            formData.append(
                "caption",
                messageInput.trim()
            );

            const response = await apiFetch(
                `/whatsapp/conversations/${selectedConversation.id}/media`,
                {
                    method: "POST",
                    body: formData
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Failed to send media."
                );
            }

            setSelectedFile(null);
            setMessageInput("");

            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }

            if (data.sentMessage) {
                setMessages(previous => [
                    ...previous,
                    data.sentMessage
                ]);
            }

            await fetchConversations();
            await fetchMessages(selectedConversation.id);

        } catch (error) {
            setSendError(
                error.message || "Unable to send media."
            );
        } finally {
            setSendingMedia(false);
        }
    };


    // ==========================================
    // CREATE NEW CONVERSATION
    // ==========================================

    const handleCreateConversation = async (event) => {
        event.preventDefault();

        if (!newChatPhone.trim()) {
            setNewChatError("Please enter a WhatsApp mobile number.");
            return;
        }

        setCreatingChat(true);
        setNewChatError("");

        try {
            const response = await apiFetch("/whatsapp/conversations", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    phone: newChatPhone.trim(),
                    customer_name: newChatName.trim()
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Failed to create conversation."
                );
            }

            if (!data.conversation) {
                throw new Error(
                    "Conversation was not returned by the server."
                );
            }

            const conversation = data.conversation;

            setShowNewChatModal(false);
            setNewChatPhone("");
            setNewChatName("");
            setNewChatError("");

            setSelectedConversation(conversation);
            setMessages([]);
            setLoadingMessages(true);

            await fetchConversations();
            await markAsRead(conversation.id);
            await fetchMessages(conversation.id);

        } catch (error) {
            setNewChatError(
                error.message || "Unable to create conversation."
            );
        } finally {
            setCreatingChat(false);
        }
    };


    // ==========================================
    // MESSAGE KEYBOARD
    // ==========================================

    const handleMessageKeyDown = (event) => {
        if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !selectedFile
        ) {
            event.preventDefault();
            handleSendMessage();
        }

        if (
            event.key === "Enter" &&
            !event.shiftKey &&
            selectedFile
        ) {
            event.preventDefault();
            handleSendMedia();
        }
    };


    // ==========================================
    // DELETE CONVERSATION
    // ==========================================

    const requestDeleteConversation = (event, conversation) => {
        event.stopPropagation();
        setDeleteConversationError("");
        setDeleteTarget(conversation);
    };

    const confirmDeleteConversation = async () => {
        if (!deleteTarget || deletingConversation) return;

        try {
            setDeletingConversation(true);
            setDeleteConversationError("");

            const response = await apiFetch(
                `/whatsapp/conversations/${deleteTarget.id}`,
                {
                    method: "DELETE"
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || "Failed to delete conversation."
                );
            }

            if (selectedConversation?.id === deleteTarget.id) {
                setSelectedConversation(null);
                setMessages([]);
                setSelectedFile(null);
            }

            const deletedLabel =
                deleteTarget.customer_name || deleteTarget.whatsapp_phone;
            setDeleteTarget(null);
            setActiveDeleteConversation(null);

            await fetchConversations();
            toast.success(`Conversation with ${deletedLabel} deleted.`);

        } catch (err) {
            setDeleteConversationError(
                err.message || "Unable to delete conversation."
            );
        } finally {
            setDeletingConversation(false);
        }
    };


    // ==========================================
    // LONG PRESS DELETE
    // ==========================================

    const startLongPress = (conversationId) => {
        longPressTriggered.current = false;

        clearTimeout(longPressTimer.current);

        longPressTimer.current = setTimeout(() => {
            setActiveDeleteConversation(conversationId);
            longPressTriggered.current = true;
        }, 600);
    };

    const cancelLongPress = () => {
        clearTimeout(longPressTimer.current);
    };

    const handleConversationClick = (conversation) => {
        if (longPressTriggered.current) {
            longPressTriggered.current = false;
            return;
        }

        setActiveDeleteConversation(null);
        handleSelectConversation(conversation);
    };


    // ==========================================
    // RENDER
    // ==========================================

    return (
        <div className="whatsapp-chats-page">

            {/* HEADER */}

            <div className="whatsapp-chats-header">
                <div>
                    <h2>WhatsApp Chats</h2>
                    <p>Manage your customer conversations</p>
                </div>

                <div className="whatsapp-chat-total">
                    {conversations.length} Conversations
                </div>
            </div>


            {/* NEW CHAT MODAL */}

            {showNewChatModal && (
                <div
                    className="whatsapp-new-chat-overlay"
                    onClick={(event) => {
                        if (
                            event.target === event.currentTarget &&
                            !creatingChat
                        ) {
                            setShowNewChatModal(false);
                        }
                    }}
                >
                    <div className="whatsapp-new-chat-modal">

                        <h3>Start New Chat</h3>

                        <p>
                            Enter the customer's WhatsApp mobile number
                            to start a conversation.
                        </p>

                        <form onSubmit={handleCreateConversation}>

                            <label>
                                Customer Name (Optional)
                            </label>

                            <input
                                type="text"
                                placeholder="Enter customer name"
                                value={newChatName}
                                onChange={(e) =>
                                    setNewChatName(e.target.value)
                                }
                                maxLength={150}
                                disabled={creatingChat}
                            />

                            <label>
                                WhatsApp Mobile Number *
                            </label>

                            <input
                                type="tel"
                                placeholder="Enter 10-digit mobile number"
                                value={newChatPhone}
                                onChange={(e) =>
                                    setNewChatPhone(e.target.value)
                                }
                                maxLength={16}
                                required
                                disabled={creatingChat}
                            />

                            {newChatError && (
                                <div className="whatsapp-new-chat-error">
                                    {newChatError}
                                </div>
                            )}

                            <div className="whatsapp-new-chat-actions">

                                <button
                                    type="button"
                                    className="whatsapp-new-chat-cancel"
                                    disabled={creatingChat}
                                    onClick={() =>
                                        setShowNewChatModal(false)
                                    }
                                >
                                    Cancel
                                </button>

                                <button
                                    type="submit"
                                    className="whatsapp-new-chat-create"
                                    disabled={
                                        creatingChat ||
                                        !newChatPhone.trim()
                                    }
                                >
                                    {creatingChat
                                        ? "Creating..."
                                        : "Create Chat"}
                                </button>

                            </div>

                        </form>
                    </div>
                </div>
            )}


            {error && (
                <div className="whatsapp-chat-error">
                    {error}
                </div>
            )}


            {/* MAIN CHAT CONTAINER */}

            <div className="whatsapp-chat-container">


                {/* LEFT SIDEBAR */}

                <div className="whatsapp-conversations">

                    <div className="whatsapp-conversations-heading">

                        <h3>Messages</h3>

                        <button
                            type="button"
                            className="whatsapp-new-chat-btn"
                            onClick={() => {
                                setNewChatPhone("");
                                setNewChatName("");
                                setNewChatError("");
                                setShowNewChatModal(true);
                            }}
                        >
                            + New Chat
                        </button>

                    </div>


                    {loadingConversations ? (
                        <div className="whatsapp-chat-empty">
                            Loading conversations...
                        </div>
                    ) : conversations.length === 0 ? (
                        <div className="whatsapp-chat-empty">
                            No conversations yet.
                        </div>
                    ) : (
                        conversations.map((conversation) => (

                            <div
                                key={conversation.id}
                                className={`whatsapp-conversation-item ${selectedConversation?.id === conversation.id
                                    ? "active"
                                    : ""
                                    } ${activeDeleteConversation === conversation.id
                                        ? "show-delete"
                                        : ""
                                    }`}
                                onPointerDown={() =>
                                    startLongPress(conversation.id)
                                }
                                onPointerUp={cancelLongPress}
                                onPointerLeave={cancelLongPress}
                                onPointerCancel={cancelLongPress}
                                onContextMenu={(event) => {
                                    event.preventDefault();
                                    setActiveDeleteConversation(conversation.id);
                                    cancelLongPress();
                                }}
                                onClick={() =>
                                    handleConversationClick(conversation)
                                }
                            >

                                <div className="whatsapp-avatar">
                                    {(
                                        conversation.customer_name ||
                                        conversation.whatsapp_phone ||
                                        "?"
                                    ).charAt(0).toUpperCase()}
                                </div>

                                <div className="whatsapp-conversation-info">

                                    <div className="whatsapp-conversation-bottom">

                                        <strong className="whatsapp-customer-name">
                                            {conversation.customer_name ||
                                                conversation.whatsapp_phone}
                                        </strong>

                                        {Number(conversation.unread_count) > 0 && (
                                            <span className="whatsapp-unread-badge">
                                                {conversation.unread_count}
                                            </span>
                                        )}

                                    </div>

                                    <p className="whatsapp-last-message">
                                        {conversation.last_message || "No messages"}
                                    </p>

                                    <small>
                                        {conversation.whatsapp_phone}
                                    </small>

                                </div>


                                <div className="whatsapp-conversation-actions">

                                    <button
                                        type="button"
                                        className="whatsapp-delete-chat-btn"
                                        title="Delete conversation"
                                        onPointerDown={(event) => {
                                            event.stopPropagation();
                                            cancelLongPress();
                                        }}
                                        onClick={(event) => {
                                            requestDeleteConversation(
                                                event,
                                                conversation
                                            );
                                        }}
                                    >
                                        🗑
                                    </button>

                                </div>

                            </div>

                        ))
                    )}

                </div>


                {/* RIGHT CHAT WINDOW */}

                <div className="whatsapp-chat-window">

                    {!selectedConversation ? (

                        <div className="whatsapp-chat-welcome">

                            <div className="whatsapp-welcome-icon">
                                💬
                            </div>

                            <h3>WhatsApp Messages</h3>

                            <p>
                                Select a conversation to view messages.
                            </p>

                        </div>

                    ) : (

                        <>

                            {/* CHAT HEADER */}

                            <div className="whatsapp-chat-header">

                                <div className="whatsapp-avatar">
                                    {(
                                        selectedConversation.customer_name ||
                                        selectedConversation.whatsapp_phone ||
                                        "?"
                                    ).charAt(0).toUpperCase()}
                                </div>

                                <div className="whatsapp-chat-header-info">

                                    <strong>
                                        {selectedConversation.customer_name ||
                                            selectedConversation.whatsapp_phone}
                                    </strong>

                                    <p>
                                        {selectedConversation.whatsapp_phone}
                                    </p>

                                    <div className={`messaging-window-indicator ${selectedConversation.messaging_window_open
                                            ? "window-open"
                                            : "window-expired"
                                        }`}>
                                        {selectedConversation.messaging_window_open
                                            ? `🟢 ${getWindowRemaining(selectedConversation.window_expires_at)}`
                                            : "🔴 Messaging window expired"}
                                    </div>

                                </div>

                            </div>

                            {/* MESSAGES */}

                            <div className="whatsapp-messages">

                                {loadingMessages ? (

                                    <div className="whatsapp-chat-empty">
                                        Loading messages...
                                    </div>

                                ) : messages.length === 0 ? (

                                    <div className="whatsapp-chat-empty">
                                        No messages in this conversation.
                                    </div>

                                ) : (

                                    messages.map((message) => {

                                        const hasMedia = Boolean(message.media_id);

                                        return (

                                            <div
                                                key={message.id}
                                                className={`whatsapp-message-row ${message.direction === "OUTBOUND"
                                                    ? "outgoing"
                                                    : "incoming"
                                                    }`}
                                            >

                                                <div className="whatsapp-message-bubble">


                                                    {/* Attachment: QR, image, video or PDF */}
                                                    {hasMedia && (
                                                        <WhatsAppMedia
                                                            message={message}
                                                        />
                                                    )}

                                                    {/* Complete message text */}
                                                    {message.message_text && (
                                                        <p className="whatsapp-full-message">
                                                            {message.message_text}
                                                        </p>
                                                    )}

                                                    {/* Attachment caption only when there is no full message */}
                                                    {!message.message_text && message.media_caption && (
                                                        <p>
                                                            {message.media_caption}
                                                        </p>
                                                    )}

                                                    <div className="message-time">
                                                        <span>{formatTime(message.timestamp)}</span>

                                                        {message.direction === "OUTBOUND" && (
                                                            <span className={`message-tick ${message.message_status === "READ"
                                                                ? "tick-read"
                                                                : message.message_status === "DELIVERED"
                                                                    ? "tick-delivered"
                                                                    : message.message_status === "FAILED"
                                                                        ? "tick-failed"
                                                                        : "tick-sent"
                                                                }`}>
                                                                {message.message_status === "FAILED"
                                                                    ? "!"
                                                                    : message.message_status === "READ" ||
                                                                        message.message_status === "DELIVERED"
                                                                        ? "✓✓"
                                                                        : "✓"}
                                                            </span>
                                                        )}
                                                    </div>

                                                </div>

                                            </div>

                                        );

                                    })

                                )}

                            </div>


                            {/* INPUT AREA */}

                            <div className="whatsapp-chat-input-area">

                                {sendError && (
                                    <div className="whatsapp-send-error">
                                        {sendError}
                                    </div>
                                )}


                                {/* SELECTED FILE PREVIEW */}

                                {selectedFile && (

                                    <div className="whatsapp-selected-file">

                                        <div>
                                            <strong>
                                                📎 {selectedFile.name}
                                            </strong>

                                            <small>
                                                {(selectedFile.size / (1024 * 1024)).toFixed(2)}
                                                {" MB"}
                                            </small>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSelectedFile(null);

                                                if (fileInputRef.current) {
                                                    fileInputRef.current.value = "";
                                                }
                                            }}
                                            disabled={sendingMedia}
                                        >
                                            ✕
                                        </button>

                                    </div>

                                )}


                                <div className="whatsapp-chat-input-row">


                                    {/* ATTACHMENT BUTTON */}

                                    <button
                                        type="button"
                                        className="whatsapp-attach-btn"
                                        title="Attach image, video or PDF"
                                        onClick={() =>
                                            fileInputRef.current?.click()
                                        }
                                        disabled={sendingMedia || sendingMessage}
                                    >
                                        📎
                                    </button>


                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,video/mp4,video/3gpp,application/pdf"
                                        hidden
                                        onChange={handleFileSelect}
                                    />


                                    <textarea
                                        value={messageInput}
                                        onChange={(e) =>
                                            setMessageInput(e.target.value)
                                        }
                                        onKeyDown={handleMessageKeyDown}
                                        placeholder={
                                            selectedFile
                                                ? "Add a caption..."
                                                : "Type a message..."
                                        }
                                        rows={1}
                                        maxLength={selectedFile ? 1024 : 4096}
                                        disabled={
                                            sendingMessage ||
                                            sendingMedia
                                        }
                                    />


                                    <button
                                        type="button"
                                        onClick={
                                            selectedFile
                                                ? handleSendMedia
                                                : handleSendMessage
                                        }
                                        disabled={
                                            sendingMessage ||
                                            sendingMedia ||
                                            (
                                                selectedFile
                                                    ? false
                                                    : !messageInput.trim()
                                            )
                                        }
                                    >
                                        {sendingMedia
                                            ? "Uploading..."
                                            : sendingMessage
                                                ? "Sending..."
                                                : selectedFile
                                                    ? "Send File"
                                                    : "Send"}
                                    </button>

                                </div>

                                <small>
                                    📎 JPG, PNG, MP4, 3GP and PDF · Maximum 16 MB
                                    <br />
                                    Enter to send · Shift + Enter for a new line
                                </small>

                            </div>

                        </>

                    )}

                </div>

            </div>

            <ConfirmDialog
                open={Boolean(deleteTarget)}
                title="Delete Conversation"
                subtitle={
                    deleteTarget
                        ? deleteTarget.customer_name || deleteTarget.whatsapp_phone
                        : ""
                }
                message="All stored messages in this conversation will also be permanently deleted."
                details={
                    deleteTarget
                        ? [
                              ...(deleteTarget.customer_name
                                  ? [{ label: "Customer", value: deleteTarget.customer_name }]
                                  : []),
                              { label: "WhatsApp Number", value: deleteTarget.whatsapp_phone },
                          ]
                        : []
                }
                confirmLabel={deletingConversation ? "Deleting..." : "Delete Conversation"}
                tone="danger"
                loading={deletingConversation}
                error={deleteConversationError}
                onCancel={() => {
                    if (!deletingConversation) {
                        setDeleteTarget(null);
                        setDeleteConversationError("");
                    }
                }}
                onConfirm={confirmDeleteConversation}
            />

        </div>
    );
};

export default WhatsAppChats;
