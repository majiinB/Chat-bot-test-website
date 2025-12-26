"use client";

import type React from "react";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Loader2, Send, XCircle, Settings } from "lucide-react";

// Mock student ID for testing
const MOCK_STUDENT_ID = "test-student-123";

const DEFAULT_API_URL = "";

type Message = {
  id: string;
  content: string;
  role: "student" | "bot";
  timestamp: Date;
};

type SessionStatus = "idle" | "active" | "ended";

export default function ChatbotTester() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("idle");
  const [isWaitingForBot, setIsWaitingForBot] = useState(false);
  const [currentMessageId, setCurrentMessageId] = useState<string | null>(null);
  const [apiBaseUrl, setApiBaseUrl] = useState(DEFAULT_API_URL);
  const [showConfig, setShowConfig] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, []);

  // Initialize or reuse a chat session
  const initializeSession = async () => {
    if (!apiBaseUrl.trim()) {
      console.error(" API URL not configured");
      return;
    }

    try {
      const response = await fetch(`${apiBaseUrl}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: MOCK_STUDENT_ID }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("Session creation failed:", response.status, errorText);
        throw new Error(`Failed to create session: ${response.status}`);
      }

      const contentType = response.headers.get("content-type");
      if (!contentType || !contentType.includes("application/json")) {
        const responseText = await response.text();
        console.error(
          "Expected JSON but received:",
          contentType,
          responseText.substring(0, 200)
        );
        throw new Error(
          "Server returned non-JSON response. Check API endpoint."
        );
      }

      const data = await response.json();
      setSessionId(data.session_id);
      setSessionStatus("active");
      setShowConfig(false);
    } catch (error) {
      console.error("Error initializing session:", error);
      setSessionStatus("idle");
    }
  };

  // Poll for bot response
  const pollForBotResponse = (messageId: string) => {
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
    }

    // Poll every 2 seconds
    pollingIntervalRef.current = setInterval(async () => {
      try {
        const response = await fetch(
          `${apiBaseUrl}/reply?message_id=${messageId}`
        );

        if (!response.ok) {
          console.error("Polling error:", response.status);
          return;
        }

        const contentType = response.headers.get("content-type");
        if (!contentType || !contentType.includes("application/json")) {
          console.error(
            "Expected JSON in poll response but received:",
            contentType
          );
          return;
        }

        const data = await response.json();

        // Check if bot reply is available
        if (data.reply && data.reply.content) {
          // Add bot message to chat
          const botMessage: Message = {
            id: data.reply.id || `bot-${Date.now()}`,
            content: data.reply.content,
            role: "bot",
            timestamp: new Date(),
          };

          setMessages((prev) => [...prev, botMessage]);
          setIsWaitingForBot(false);
          setCurrentMessageId(null);

          // Stop polling
          if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
          }
        }
      } catch (error) {
        console.error("Error polling for response:", error);
      }
    }, 2000);
  };

  // Send user message
  const handleSendMessage = async () => {
    if (!input.trim() || !sessionId || isWaitingForBot) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      content: input.trim(),
      role: "student",
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsWaitingForBot(true);

    try {
      const response = await fetch(`${apiBaseUrl}/message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionId,
          content: userMessage.content,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("Send message failed:", response.status, errorText);
        throw new Error(`Failed to send message: ${response.status}`);
      }

      const contentType = response.headers.get("content-type");
      if (!contentType || !contentType.includes("application/json")) {
        const responseText = await response.text();
        console.error(
          "Expected JSON but received:",
          contentType,
          responseText.substring(0, 200)
        );
        throw new Error("Server returned non-JSON response");
      }

      const data = await response.json();
      setCurrentMessageId(data.message_id);

      // Start polling for bot response
      pollForBotResponse(data.message_id);
    } catch (error) {
      console.error("Error sending message:", error);
      setIsWaitingForBot(false);
    }
  };

  // End chat session
  const handleEndSession = async () => {
    if (!sessionId) return;

    try {
      const response = await fetch(`${apiBaseUrl}/session/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("End session failed:", response.status, errorText);
        throw new Error(`Failed to end session: ${response.status}`);
      }

      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        await response.json();
      }

      setSessionStatus("ended");
      setIsWaitingForBot(false);

      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    } catch (error) {
      console.error("Error ending session:", error);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="min-h-screen bg-background p-4 md:p-8">
      <div className="mx-auto max-w-4xl">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground">Chatbot Tester</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Developer testing interface for the chatbot
          </p>
          <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
            <span>
              Session ID:{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono">
                {sessionId || "Not connected"}
              </code>
            </span>
            <span>
              Status:{" "}
              <span
                className={`font-medium ${
                  sessionStatus === "active"
                    ? "text-primary"
                    : sessionStatus === "ended"
                    ? "text-destructive"
                    : "text-accent"
                }`}
              >
                {sessionStatus}
              </span>
            </span>
          </div>
        </div>

        {showConfig && (
          <Card className="mb-4 p-4">
            <div className="flex items-start gap-3">
              <Settings className="h-5 w-5 text-primary mt-1" />
              <div className="flex-1">
                <h3 className="mb-2 text-sm font-semibold">
                  Backend API Configuration
                </h3>
                <p className="mb-3 text-xs text-muted-foreground">
                  Enter your backend API base URL (e.g.,
                  http://localhost:3001/api/chat or https://your-api.com/chat)
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={apiBaseUrl}
                    onChange={(e) => setApiBaseUrl(e.target.value)}
                    placeholder="https://your-backend-api.com/api/chat"
                    className="flex-1 rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <Button
                    onClick={initializeSession}
                    disabled={!apiBaseUrl.trim() || sessionStatus === "active"}
                  >
                    Connect
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}

        {/* Chat Window */}
        <Card className="mb-4 flex h-[600px] flex-col">
          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 && (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                <p>
                  {sessionStatus === "idle"
                    ? "Configure your API URL and connect to start chatting"
                    : "No messages yet. Start the conversation!"}
                </p>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${
                  message.role === "student" ? "justify-end" : "justify-start"
                }`}
              >
                <div
                  className={`max-w-[80%] rounded-lg px-4 py-2 ${
                    message.role === "student"
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-secondary-foreground"
                  }`}
                >
                  <p className="text-sm leading-relaxed">{message.content}</p>
                  <span className="mt-1 block text-xs opacity-70">
                    {message.timestamp.toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}

            {/* Bot is thinking indicator */}
            {isWaitingForBot && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-lg bg-secondary px-4 py-2 text-secondary-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span className="text-sm">Bot is thinking...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="border-t p-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                disabled={sessionStatus !== "active" || isWaitingForBot}
                placeholder={
                  sessionStatus === "active"
                    ? "Type your message..."
                    : "Connect to backend first"
                }
                className="flex-1 rounded-md border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              />
              <Button
                onClick={handleSendMessage}
                disabled={
                  !input.trim() || sessionStatus !== "active" || isWaitingForBot
                }
                size="icon"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </Card>

        {/* Controls */}
        <div className="flex gap-3">
          <Button
            onClick={handleEndSession}
            disabled={sessionStatus !== "active"}
            variant="destructive"
            className="gap-2"
          >
            <XCircle className="h-4 w-4" />
            End Chat Session
          </Button>
          <Button
            onClick={() => {
              setMessages([]);
              setSessionStatus("idle");
              setSessionId(null);
              setShowConfig(true);
            }}
            variant="outline"
          >
            {sessionStatus === "idle" ? "Change API URL" : "Start New Session"}
          </Button>
        </div>

        <Card className="mt-6 p-4">
          <h3 className="mb-2 text-sm font-semibold">API Endpoints</h3>
          <div className="space-y-1 text-xs text-muted-foreground">
            <p>
              • Create Session:{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                POST {apiBaseUrl || "[not configured]"}/session
              </code>
            </p>
            <p>
              • Send Message:{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                POST {apiBaseUrl || "[not configured]"}/message
              </code>
            </p>
            <p>
              • Poll Reply:{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                GET {apiBaseUrl || "[not configured]"}/reply?message_id=...
              </code>
            </p>
            <p>
              • End Session:{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                POST {apiBaseUrl || "[not configured]"}/session/end
              </code>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
