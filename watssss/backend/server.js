// server.js - Node.js Express server with MongoDB integration
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const socketIo = require('socket.io');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: process.env.CLIENT_URL || "http://localhost:3000",
        methods: ["GET", "POST"]
    }
});

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100 // limit each IP to 100 requests per windowMs
});
app.use('/api/', limiter);

// MongoDB Connection
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb+srv://id4ankitttt:<xuBK81oZjOtI9ziL>@cluster0.poi4yek.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0';

mongoose.connect(MONGODB_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
})
.then(() => console.log('Connected to MongoDB'))
.catch(err => console.error('MongoDB connection error:', err));

// Schemas
const MessageSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    conversationId: { type: String, required: true },
    text: { type: String, required: true },
    sender: { type: String, enum: ['business', 'customer'], required: true },
    senderPhone: { type: String },
    timestamp: { type: Date, default: Date.now },
    status: { type: String, enum: ['sent', 'delivered', 'read'], default: 'sent' },
    type: { type: String, enum: ['text', 'image', 'document'], default: 'text' },
    metadata: {
        fileName: String,
        fileSize: Number,
        mimeType: String,
        url: String
    }
}, { timestamps: true });

const ConversationSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    businessId: { type: String, required: true },
    customerName: { type: String, required: true },
    customerPhone: { type: String, required: true },
    lastMessage: {
        text: String,
        timestamp: Date,
        sender: String
    },
    unreadCount: { type: Number, default: 0 },
    lastSeen: { type: String, default: 'offline' },
    tags: [String],
    archived: { type: Boolean, default: false },
    starred: { type: Boolean, default: false }
}, { timestamps: true });

const BusinessSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: String,
    address: String,
    settings: {
        autoReply: { type: Boolean, default: false },
        autoReplyMessage: String,
        businessHours: {
            enabled: { type: Boolean, default: false },
            start: String,
            end: String,
            days: [String]
        },
        notifications: { type: Boolean, default: true }
    }
}, { timestamps: true });

// Models
const Message = mongoose.model('Message', MessageSchema);
const Conversation = mongoose.model('Conversation', ConversationSchema);
const Business = mongoose.model('Business', BusinessSchema);

// Socket.IO connection handling
const connectedUsers = new Map();

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('join_business', (businessId) => {
        socket.join(`business_${businessId}`);
        connectedUsers.set(socket.id, businessId);
        console.log(`Business ${businessId} joined`);
    });

    socket.on('disconnect', () => {
        connectedUsers.delete(socket.id);
        console.log('User disconnected:', socket.id);
    });
});

// API Routes

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'OK', 
        message: 'WhatsApp Business API is running',
        timestamp: new Date().toISOString(),
        mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
    });
});

// Get all conversations for a business
app.get('/api/conversations/:businessId', async (req, res) => {
    try {
        const { businessId } = req.params;
        const { page = 1, limit = 50, search, archived = false } = req.query;

        const query = { 
            businessId,
            archived: archived === 'true'
        };

        if (search) {
            query.$or = [
                { customerName: { $regex: search, $options: 'i' } },
                { customerPhone: { $regex: search, $options: 'i' } },
                { 'lastMessage.text': { $regex: search, $options: 'i' } }
            ];
        }

        const conversations = await Conversation.find(query)
            .sort({ 'lastMessage.timestamp': -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .lean();

        // Get message counts for each conversation
        const conversationsWithCounts = await Promise.all(
            conversations.map(async (conv) => {
                const messageCount = await Message.countDocuments({ conversationId: conv.id });
                return {
                    ...conv,
                    messageCount,
                    avatar: conv.customerName.split(' ').map(n => n[0]).join('').toUpperCase()
                };
            })
        );

        const total = await Conversation.countDocuments(query);

        res.json({
            conversations: conversationsWithCounts,
            pagination: {
                currentPage: parseInt(page),
                totalPages: Math.ceil(total / limit),
                totalItems: total,
                hasNext: page * limit < total,
                hasPrev: page > 1
            }
        });
    } catch (error) {
        console.error('Error fetching conversations:', error);
        res.status(500).json({ error: 'Failed to fetch conversations' });
    }
});

// Get messages for a conversation
app.get('/api/conversations/:conversationId/messages', async (req, res) => {
    try {
        const { conversationId } = req.params;
        const { page = 1, limit = 50 } = req.query;

        const messages = await Message.find({ conversationId })
            .sort({ timestamp: -1 })
            .limit(limit * 1)
            .skip((page - 1) * limit)
            .lean();

        const total = await Message.countDocuments({ conversationId });

        // Mark messages as read if requested
        if (req.query.markAsRead === 'true') {
            await Conversation.findOneAndUpdate(
                { id: conversationId },
                { unreadCount: 0 }
            );
        }

        res.json({
            messages: messages.reverse(), // Return in chronological order
            pagination: {
                currentPage: parseInt(page),
                totalPages: Math.ceil(total / limit),
                totalItems: total,
                hasNext: page * limit < total,
                hasPrev: page > 1
            }
        });
    } catch (error) {
        console.error('Error fetching messages:', error);
        res.status(500).json({ error: 'Failed to fetch messages' });
    }
});

// Send a message
app.post('/api/messages', async (req, res) => {
    try {
        const { conversationId, text, businessId, type = 'text', metadata } = req.body;

        if (!conversationId || !text || !businessId) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // Check if conversation exists
        const conversation = await Conversation.findOne({ id: conversationId });
        if (!conversation) {
            return res.status(404).json({ error: 'Conversation not found' });
        }

        // Create new message
        const message = new Message({
            id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            conversationId,
            text,
            sender: 'business',
            senderPhone: businessId,
            type,
            metadata
        });

        await message.save();

        // Update conversation with last message
        await Conversation.findOneAndUpdate(
            { id: conversationId },
            {
                'lastMessage.text': text,
                'lastMessage.timestamp': message.timestamp,
                'lastMessage.sender': 'business'
            }
        );

        // Emit message to connected clients
        io.to(`business_${businessId}`).emit('new_message', {
            conversationId,
            message: message.toObject()
        });

        // Simulate message status updates
        setTimeout(async () => {
            message.status = 'delivered';
            await message.save();
            io.to(`business_${businessId}`).emit('message_status_update', {
                messageId: message.id,
                status: 'delivered'
            });
        }, 1000);

        setTimeout(async () => {
            message.status = 'read';
            await message.save();
            io.to(`business_${businessId}`).emit('message_status_update', {
                messageId: message.id,
                status: 'read'
            });
        }, 3000);

        res.status(201).json({ message: message.toObject() });
    } catch (error) {
        console.error('Error sending message:', error);
        res.status(500).json({ error: 'Failed to send message' });
    }
});

// Create new conversation
app.post('/api/conversations', async (req, res) => {
    try {
        const { businessId, customerName, customerPhone, initialMessage } = req.body;

        if (!businessId || !customerName || !customerPhone) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // Check if conversation already exists
        const existingConv = await Conversation.findOne({ 
            businessId, 
            customerPhone 
        });

        if (existingConv) {
            return res.status(409).json({ 
                error: 'Conversation already exists',
                conversation: existingConv
            });
        }

        // Create new conversation
        const conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        
        const conversation = new Conversation({
            id: conversationId,
            businessId,
            customerName,
            customerPhone,
            lastMessage: initialMessage ? {
                text: initialMessage,
                timestamp: new Date(),
                sender: 'business'
            } : undefined
        });

        await conversation.save();

        // Create initial message if provided
        if (initialMessage) {
            const message = new Message({
                id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                conversationId,
                text: initialMessage,
                sender: 'business',
                senderPhone: businessId
            });

            await message.save();
        }

        res.status(201).json({ 
            conversation: {
                ...conversation.toObject(),
                avatar: customerName.split(' ').map(n => n[0]).join('').toUpperCase()
            }
        });
    } catch (error) {
        console.error('Error creating conversation:', error);
        res.status(500).json({ error: 'Failed to create conversation' });
    }
});

// Receive incoming message (webhook simulation)
app.post('/api/webhook/message', async (req, res) => {
    try {
        const { from, to, body, messageId, timestamp } = req.body;

        if (!from || !to || !body) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        // Find or create conversation
        let conversation = await Conversation.findOne({
            businessId: to,
            customerPhone: from
        });

        let conversationId;
        if (!conversation) {
            conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            conversation = new Conversation({
                id: conversationId,
                businessId: to,
                customerName: `Customer ${from.slice(-4)}`, // Default name
                customerPhone: from,
                lastMessage: {
                    text: body,
                    timestamp: new Date(timestamp || Date.now()),
                    sender: 'customer'
                },
                unreadCount: 1
            });
            await conversation.save();
        } else {
            conversationId = conversation.id;
            // Update conversation
            await Conversation.findOneAndUpdate(
                { id: conversationId },
                {
                    'lastMessage.text': body,
                    'lastMessage.timestamp': new Date(timestamp || Date.now()),
                    'lastMessage.sender': 'customer',
                    $inc: { unreadCount: 1 }
                }
            );
        }

        // Create message
        const message = new Message({
            id: messageId || `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            conversationId,
            text: body,
            sender: 'customer',
            senderPhone: from,
            timestamp: new Date(timestamp || Date.now())
        });

        await message.save();

        // Emit to connected business clients
        io.to(`business_${to}`).emit('incoming_message', {
            conversationId,
            message: message.toObject(),
            conversation: conversation.toObject()
        });

        res.json({ success: true, messageId: message.id });
    } catch (error) {
        console.error('Error processing incoming message:', error);
        res.status(500).json({ error: 'Failed to process message' });
    }
});

// Business management endpoints
app.get('/api/business/:businessId', async (req, res) => {
    try {
        const { businessId } = req.params;
        const business = await Business.findOne({ id: businessId });
        
        if (!business) {
            return res.status(404).json({ error: 'Business not found' });
        }

        res.json({ business });
    } catch (error) {
        console.error('Error fetching business:', error);
        res.status(500).json({ error: 'Failed to fetch business' });
    }
});

app.put('/api/business/:businessId', async (req, res) => {
    try {
        const { businessId } = req.params;
        const updateData = req.body;

        const business = await Business.findOneAndUpdate(
            { id: businessId },
            updateData,
            { new: true, upsert: true }
        );

        res.json({ business });
    } catch (error) {
        console.error('Error updating business:', error);
        res.status(500).json({ error: 'Failed to update business' });
    }
});

// Analytics endpoints
app.get('/api/analytics/:businessId', async (req, res) => {
    try {
        const { businessId } = req.params;
        const { period = '7d' } = req.query;

        const periodMs = {
            '1d': 24 * 60 * 60 * 1000,
            '7d': 7 * 24 * 60 * 60 * 1000,
            '30d': 30 * 24 * 60 * 60 * 1000
        };

        const startDate = new Date(Date.now() - periodMs[period]);

        // Get conversation metrics
        const totalConversations = await Conversation.countDocuments({ businessId });
        const newConversations = await Conversation.countDocuments({
            businessId,
            createdAt: { $gte: startDate }
        });

        // Get message metrics
        const totalMessages = await Message.countDocuments({
            conversationId: { $in: await Conversation.distinct('id', { businessId }) }
        });

        const sentMessages = await Message.countDocuments({
            conversationId: { $in: await Conversation.distinct('id', { businessId }) },
            sender: 'business',
            timestamp: { $gte: startDate }
        });

        const receivedMessages = await Message.countDocuments({
            conversationId: { $in: await Conversation.distinct('id', { businessId }) },
            sender: 'customer',
            timestamp: { $gte: startDate }
        });

        // Response time analytics
        const conversations = await Conversation.find({ businessId });
        let totalResponseTime = 0;
        let responseCount = 0;

        for (const conv of conversations.slice(0, 100)) { // Sample for performance
            const messages = await Message.find({ conversationId: conv.id })
                .sort({ timestamp: 1 })
                .limit(20);

            for (let i = 0; i < messages.length - 1; i++) {
                if (messages[i].sender === 'customer' && messages[i + 1].sender === 'business') {
                    const responseTime = messages[i + 1].timestamp - messages[i].timestamp;
                    totalResponseTime += responseTime;
                    responseCount++;
                }
            }
        }

        const avgResponseTime = responseCount > 0 ? totalResponseTime / responseCount : 0;

        res.json({
            period,
            metrics: {
                totalConversations,
                newConversations,
                totalMessages,
                sentMessages,
                receivedMessages,
                avgResponseTimeMs: Math.round(avgResponseTime),
                avgResponseTimeFormatted: formatDuration(avgResponseTime)
            },
            timestamp: new Date().toISOString()
        });
    } catch (error) {
        console.error('Error fetching analytics:', error);
        res.status(500).json({ error: 'Failed to fetch analytics' });
    }
});

// Utility functions
function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) {
        return `${hours}h ${minutes % 60}m`;
    } else if (minutes > 0) {
        return `${minutes}m ${seconds % 60}s`;
    } else {
        return `${seconds}s`;
    }
}

// Archive/unarchive conversation
app.put('/api/conversations/:conversationId/archive', async (req, res) => {
    try {
        const { conversationId } = req.params;
        const { archived = true } = req.body;

        const conversation = await Conversation.findOneAndUpdate(
            { id: conversationId },
            { archived },
            { new: true }
        );

        if (!conversation) {
            return res.status(404).json({ error: 'Conversation not found' });
        }

        res.json({ conversation });
    } catch (error) {
        console.error('Error archiving conversation:', error);
        res.status(500).json({ error: 'Failed to archive conversation' });
    }
});

// Star/unstar conversation
app.put('/api/conversations/:conversationId/star', async (req, res) => {
    try {
        const { conversationId } = req.params;
        const { starred = true } = req.body;

        const conversation = await Conversation.findOneAndUpdate(
            { id: conversationId },
            { starred },
            { new: true }
        );

        if (!conversation) {
            return res.status(404).json({ error: 'Conversation not found' });
        }

        res.json({ conversation });
    } catch (error) {
        console.error('Error starring conversation:', error);
        res.status(500).json({ error: 'Failed to star conversation' });
    }
});

// Delete conversation
app.delete('/api/conversations/:conversationId', async (req, res) => {
    try {
        const { conversationId } = req.params;

        // Delete all messages in the conversation
        await Message.deleteMany({ conversationId });

        // Delete the conversation
        const conversation = await Conversation.findOneAndDelete({ id: conversationId });

        if (!conversation) {
            return res.status(404).json({ error: 'Conversation not found' });
        }

        res.json({ success: true, message: 'Conversation deleted successfully' });
    } catch (error) {
        console.error('Error deleting conversation:', error);
        res.status(500).json({ error: 'Failed to delete conversation' });
    }
});

// Error handling middleware
app.use((error, req, res, next) => {
    console.error('Unhandled error:', error);
    res.status(500).json({ 
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? error.message : 'Something went wrong'
    });
});

// 404 handler
app.use('*', (req, res) => {
    res.status(404).json({ error: 'Route not found' });
});

// Server startup
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`MongoDB URI: ${MONGODB_URI}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully');
    server.close(() => {
        console.log('Process terminated');
        mongoose.connection.close();
    });
});

module.exports = { app, server, io };