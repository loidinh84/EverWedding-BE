const cloudApiUrl = String(
  process.env.PUBLIC_API_URL || process.env.RENDER_EXTERNAL_URL || ""
)
  .trim()
  .replace(/\/+$/, "");

const swaggerSpec = {
  openapi: "3.0.3",
  info: {
    title: "EverWedding Backend API",
    version: "1.0.0-rc",
    description:
      "Tài liệu OpenAPI 3.0 toàn phần cho hệ thống quản lý lễ cưới EverWedding (Release v1.0-rc). Bao phủ đầy đủ các phân hệ: Xác thực JWT & RBAC, Hồ sơ đám cưới & Cổng công khai, Quản lý khách mời & bảo mật PII (Luật BVDLCN 2025), Sơ đồ bàn tiệc, Ngân sách & cảnh báo 85%/100%, Nhà cung cấp & hợp đồng, Checklist theo mốc, Album ảnh Cloudinary có kiểm duyệt, Hộp quà VietQR & gói dịch vụ, Trợ lý AI (Chatbot 2 chế độ, Tool Calling nháp/xác nhận, RAG & JSONL), Nhật ký Audit Logs tập trung và Cổng Admin giám sát (Kill-Switch AI, duyệt đơn, cấu hình hệ thống & Master Data).",
  },
  servers: [
    ...(cloudApiUrl
      ? [
          {
            url: cloudApiUrl,
            description: "Production Cloud Server (HTTPS)",
          },
        ]
      : []),
    {
      url: "/",
      description: "Current Server Origin",
    },
    {
      url: "http://localhost:5000",
      description: "Local Development Server",
    },
  ],
  tags: [
    { name: "System", description: "Kiểm tra trạng thái hệ thống & tài liệu API" },
    { name: "Auth", description: "Xác thực JWT, quản lý mật khẩu & RBAC" },
    {
      name: "Weddings",
      description: "Quản lý hồ sơ đám cưới, cộng tác viên, cấu hình tính năng & gửi thư mời HTML",
    },
    {
      name: "Public Wedding",
      description: "Cổng công khai Website cưới, Thiệp mời, Thu thập liên hệ & Xác nhận RSVP (đã bảo vệ PII)",
    },
    {
      name: "Guests",
      description: "Quản lý khách mời, phân nhóm, validate SĐT, thống kê & thiệp mời theo token (PII tuân thủ Luật 2025)",
    },
    {
      name: "Tables",
      description: "Quản lý bàn tiệc, sơ đồ tọa độ & xếp chỗ ngồi (tables, seat_assignments)",
    },
    {
      name: "Budgets",
      description: "Quản lý ngân sách cưới, danh mục, khoản chi & cảnh báo vượt hạn mức (≥ 85% / ≥ 100%)",
    },
    {
      name: "AI Chatbot",
      description:
        "Chatbot AI 2 chế độ (Khách mời 24/7 & Trợ lý cặp đôi), lọc câu hỏi ngoài phạm vi & che PII (SĐT/Email/STK) trước khi gửi LLM (EW-75)",
    },
    {
      name: "Gifts",
      description: "Hộp quà mừng VietQR & Sổ vàng mừng cưới (gift_accounts, gifts)",
    },
    {
      name: "Subscriptions",
      description: "Bảng giá gói dịch vụ (Free / Pro / VIP), mã ưu đãi & thanh toán nâng cấp qua VietQR",
    },
    {
      name: "Tasks",
      description:
        "Checklist công việc cưới theo mốc thời gian (12m, 6m, 3m, 1m, 1w, wedding_day), khởi tạo tự động từ mẫu & thống kê tiến độ",
    },
    {
      name: "Albums",
      description:
        "Album ảnh cưới Cloudinary, cổng khách mời tải ảnh có kiểm duyệt (is_approved) & xử lý báo cáo vi phạm (photo_reports)",
    },
    {
      name: "Vendors",
      description: "Quản lý nhà cung cấp, danh mục dịch vụ, hợp đồng & nhắc hạn thanh toán/đặt cọc (EW-81)",
    },
    {
      name: "Admin",
      description:
        "Cổng quản trị giám sát toàn hệ thống (Admin Only): KPI tổng quan, quản lý tài khoản/đám cưới/đơn VietQR, AI Ops & Kill-Switch, kiểm duyệt báo cáo ảnh, tra cứu & xuất CSV Audit Logs, hộp thư góp ý, Master Data & cấu hình hệ thống (EW-83)",
    },
    { name: "Uploads", description: "Tải lên, liệt kê và xoá ảnh trên Cloudinary" },
    { name: "Feedbacks", description: "Gửi góp ý người dùng" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
    schemas: {
      ErrorResponse: {
        type: "object",
        properties: {
          status: { type: "string", example: "fail" },
          message: { type: "string", example: "Dữ liệu không hợp lệ!" },
        },
      },
      User: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          email: { type: "string", format: "email" },
          full_name: { type: "string" },
          role: { type: "string", enum: ["couple", "guest", "admin"] },
          is_active: { type: "boolean" },
          created_at: { type: "string", format: "date-time" },
        },
      },
      Wedding: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          owner_id: { type: "string", format: "uuid" },
          title: { type: "string" },
          bride_name: { type: "string", nullable: true },
          groom_name: { type: "string", nullable: true },
          wedding_date: { type: "string", format: "date", nullable: true },
          venue_name: { type: "string", nullable: true },
          venue_address: { type: "string", nullable: true },
          slug: { type: "string" },
          total_budget: { type: "number" },
          status: { type: "string", enum: ["draft", "active", "completed"] },
        },
      },
      GuestGroup: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Nhà cô dâu" },
          side: { type: "string", enum: ["groom", "bride", "both"] },
        },
      },
      Guest: {
        type: "object",
        description:
          "Bản ghi khách mời đầy đủ (chỉ trả nguyên vẹn SĐT/email/invite_token cho admin, chủ sự kiện hoặc cộng tác viên editor; vai trò viewer nhận bản đã che giấu PII).",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          group_id: { type: "string", format: "uuid", nullable: true },
          full_name: { type: "string", example: "Nguyễn Thị Lan" },
          phone: { type: "string", nullable: true, example: "0909123456" },
          email: { type: "string", format: "email", nullable: true },
          max_companions: { type: "integer", minimum: 0, maximum: 10 },
          invite_token: {
            type: "string",
            description: "Token 64 ký tự hex (bị ẩn đối với viewer và API công khai)",
          },
          rsvp_status: {
            type: "string",
            enum: ["pending", "accepted", "attending", "declined"],
          },
          attending_count: { type: "integer", minimum: 0 },
          dietary_note: { type: "string", nullable: true },
          wish_message: { type: "string", nullable: true },
          responded_at: { type: "string", format: "date-time", nullable: true },
          guest_groups: { $ref: "#/components/schemas/GuestGroup" },
        },
      },
      PublicGuestMasked: {
        type: "object",
        description:
          "Bản ghi khách mời đã tối thiểu hoá & che giấu PII theo Luật Bảo vệ dữ liệu cá nhân 2025 (SĐT và email được che giấu, không trả invite_token).",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          group_id: { type: "string", format: "uuid", nullable: true },
          full_name: { type: "string", example: "Nguyễn Thị Lan" },
          phone: { type: "string", nullable: true, example: "090****456" },
          email: { type: "string", nullable: true, example: "la***@example.com" },
          max_companions: { type: "integer" },
          rsvp_status: { type: "string", enum: ["pending", "accepted", "declined"] },
          attending_count: { type: "integer" },
          dietary_note: { type: "string", nullable: true },
          wish_message: { type: "string", nullable: true },
          responded_at: { type: "string", format: "date-time", nullable: true },
        },
      },
      GuestStats: {
        type: "object",
        properties: {
          totalGuests: { type: "integer" },
          attendingGuests: { type: "integer" },
          declinedGuests: { type: "integer" },
          pendingGuests: { type: "integer" },
          totalAttendeesCount: { type: "integer" },
        },
      },
      SendEmailPayload: {
        type: "object",
        properties: {
          recipients: {
            oneOf: [
              { type: "array", items: { type: "string", format: "email" } },
              { type: "string", example: "a@example.com, b@example.com" },
            ],
            description:
              "Nếu bỏ trống sẽ tự gom & khử trùng email hợp lệ từ bảng guests và collect_contacts.",
          },
          senderName: { type: "string", example: "Minh & Hoa" },
          subject: { type: "string", example: "Thiệp mời dự tiệc cưới" },
          headline: { type: "string" },
          body: { type: "string" },
          buttonText: { type: "string", example: "Mở thiệp & xác nhận RSVP" },
          ctaUrl: { type: "string", format: "uri" },
        },
      },
      UploadImageResult: {
        type: "object",
        properties: {
          url: { type: "string", format: "uri" },
          publicId: { type: "string" },
          width: { type: "integer" },
          height: { type: "integer" },
          format: { type: "string" },
          bytes: { type: "integer" },
        },
      },
      SeatAssignment: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          table_id: { type: "string", format: "uuid" },
          guest_id: { type: "string", format: "uuid" },
          seat_count: { type: "integer", minimum: 1, maximum: 20 },
          guests: { $ref: "#/components/schemas/Guest" },
        },
      },
      Table: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Bàn 01 (VIP)" },
          capacity: { type: "integer", minimum: 1, maximum: 100 },
          shape: {
            type: "string",
            enum: ["round", "rectangle", "square", "oval", "long"],
            default: "round",
          },
          menu: {
            type: "string",
            nullable: true,
            maxLength: 255,
            example: "Thực đơn mặn VIP 1",
          },
          pos_x: { type: "number" },
          pos_y: { type: "number" },
          occupiedSeats: { type: "integer" },
          availableSeats: { type: "integer" },
          seat_assignments: {
            type: "array",
            items: { $ref: "#/components/schemas/SeatAssignment" },
          },
        },
      },
      SeatingSummary: {
        type: "object",
        properties: {
          totalTables: { type: "integer" },
          totalCapacity: { type: "integer" },
          assignedSeats: { type: "integer" },
          availableSeats: { type: "integer" },
          totalGuests: { type: "integer" },
          assignedGuests: { type: "integer" },
          unassignedGuests: { type: "integer" },
          fullTables: { type: "integer" },
        },
      },
      BudgetAlert: {
        type: "object",
        properties: {
          scope: { type: "string", enum: ["overall", "category"] },
          targetId: { type: "string", format: "uuid" },
          targetName: { type: "string" },
          level: { type: "string", enum: ["warning", "exceeded"] },
          thresholdPercent: { type: "number", enum: [85, 100] },
          usagePercent: { type: "number", example: 87.5 },
          budgetLimit: { type: "number" },
          spentAmount: { type: "number" },
          overAmount: { type: "number" },
          message: { type: "string" },
        },
      },
      BudgetCategory: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Nhà hàng, Tiệc cưới & Đồ uống" },
          planned_amount: { type: "number" },
          estimatedAmount: { type: "number" },
          actualAmount: { type: "number" },
          paidAmount: { type: "number" },
          spentAmount: { type: "number" },
          remainingAmount: { type: "number" },
          overAmount: { type: "number" },
          usagePercent: { type: "number" },
          alertLevel: { type: "string", enum: ["safe", "warning", "exceeded"] },
          expenseCount: { type: "integer" },
        },
      },
      Expense: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          category_id: { type: "string", format: "uuid" },
          vendor_id: { type: "string", format: "uuid", nullable: true },
          title: { type: "string", example: "Đặt cọc sảnh tiệc White Palace" },
          estimated_amount: { type: "number" },
          actual_amount: { type: "number" },
          paid_amount: { type: "number" },
          effective_amount: { type: "number" },
          due_date: { type: "string", format: "date", nullable: true },
          payment_status: { type: "string", enum: ["unpaid", "deposit", "paid"] },
        },
      },
      BudgetSummary: {
        type: "object",
        properties: {
          weddingId: { type: "string", format: "uuid" },
          totalBudget: { type: "number" },
          effectiveTotalBudget: { type: "number" },
          totalPlanned: { type: "number" },
          unallocatedBudget: { type: "number" },
          totalEstimated: { type: "number" },
          totalActual: { type: "number" },
          totalPaid: { type: "number" },
          totalUnpaid: { type: "number" },
          totalSpent: { type: "number" },
          remainingBudget: { type: "number" },
          overBudgetAmount: { type: "number" },
          usagePercent: { type: "number" },
          alertLevel: { type: "string", enum: ["safe", "warning", "exceeded"] },
          alerts: {
            type: "array",
            items: { $ref: "#/components/schemas/BudgetAlert" },
          },
          categories: {
            type: "array",
            items: { $ref: "#/components/schemas/BudgetCategory" },
          },
        },
      },
      AiChatResponse: {
        type: "object",
        properties: {
          mode: { type: "string", enum: ["owner", "guest"] },
          memberRole: { type: "string", enum: ["admin", "owner", "editor", "viewer", "guest"] },
          weddingId: { type: "string", format: "uuid", nullable: true },
          reply: { type: "string" },
          provider: { type: "string", example: "openai" },
          model: { type: "string", example: "openai/gpt-oss-120b" },
          usage: {
            type: "object",
            properties: {
              inputTokens: { type: "integer" },
              outputTokens: { type: "integer" },
              totalTokens: { type: "integer" },
            },
          },
          cost: { type: "number" },
          latencyMs: { type: "integer" },
          guardrail: {
            type: "object",
            properties: {
              blocked: { type: "boolean" },
              reason: { type: "string", nullable: true },
            },
          },
          piiProtection: {
            type: "object",
            properties: {
              redacted: { type: "boolean" },
              counts: {
                type: "object",
                properties: {
                  email: { type: "integer" },
                  phone: { type: "integer" },
                  bankAccount: { type: "integer" },
                  idNumber: { type: "integer" },
                },
              },
            },
          },
        },
      },
      AiSession: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          weddingId: { type: "string", format: "uuid" },
          mode: { type: "string", enum: ["owner", "guest"] },
          title: { type: "string" },
          messageCount: { type: "integer" },
          lastMessage: { type: "string" },
          createdAt: { type: "string", format: "date-time" },
          updatedAt: { type: "string", format: "date-time" },
        },
      },
      GiftAccount: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          bank_code: { type: "string", example: "VCB" },
          account_number: { type: "string", example: "1028472918" },
          account_name: { type: "string", example: "NGUYEN MINH ANH" },
          qr_image: { type: "string", format: "uri" },
          qr_url: { type: "string", format: "uri" },
          is_enabled: { type: "boolean" },
        },
      },
      Gift: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          guest_id: { type: "string", format: "uuid", nullable: true },
          giver_name: { type: "string", example: "Gia đình Bác Hùng" },
          amount: { type: "number", example: 5000000 },
          message: { type: "string" },
          status: { type: "string", enum: ["pending", "confirmed"] },
          created_at: { type: "string", format: "date-time" },
        },
      },
      SubscriptionOrder: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          order_code: { type: "string", example: "EW-A1B2C3" },
          plan_id: { type: "string", enum: ["pro", "vip"] },
          cycle_id: { type: "string", enum: ["event", "lifetime"] },
          promo_code: { type: "string", nullable: true, example: "MUACUOI25" },
          discount_percent: { type: "integer", example: 25 },
          original_amount: { type: "number", example: 499000 },
          final_amount: { type: "number", example: 374000 },
          payment_method: { type: "string", example: "vietqr" },
          transfer_note: { type: "string" },
          status: { type: "string", enum: ["pending", "paid"] },
          qr_url: { type: "string", format: "uri" },
        },
      },
      ServiceCategory: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Nhà hàng & Tiệc cưới" },
          icon: { type: "string", nullable: true, example: "utensils" },
        },
      },
      VendorContract: {
        type: "object",
        nullable: true,
        properties: {
          contract_code: { type: "string", nullable: true, example: "HD-WP-2026" },
          signed_date: { type: "string", format: "date", nullable: true },
          contract_value: { type: "number", example: 120000000 },
          deposit_amount: { type: "number", example: 30000000 },
          deposit_due_date: { type: "string", format: "date", nullable: true },
          final_due_date: { type: "string", format: "date", nullable: true },
          contract_url: { type: "string", format: "uri", nullable: true },
          contact_person: { type: "string", nullable: true },
          terms: { type: "string", nullable: true },
          status: {
            type: "string",
            enum: ["draft", "negotiating", "signed", "completed", "cancelled"],
          },
        },
      },
      Vendor: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          service_category_id: { type: "string", format: "uuid", nullable: true },
          name: { type: "string", example: "White Palace Hoàng Văn Thụ" },
          phone: { type: "string", nullable: true, example: "0909888777" },
          email: { type: "string", format: "email", nullable: true },
          address: { type: "string", nullable: true },
          note: { type: "string", nullable: true },
          status: {
            type: "string",
            enum: ["considering", "contacted", "booked", "completed", "cancelled"],
          },
          service_categories: { $ref: "#/components/schemas/ServiceCategory" },
          contract: { $ref: "#/components/schemas/VendorContract" },
          paymentSummary: {
            type: "object",
            properties: {
              contractValue: { type: "number" },
              expensesTotal: { type: "number" },
              totalPaid: { type: "number" },
              totalRemaining: { type: "number" },
              paymentStatus: { type: "string", enum: ["unpaid", "deposit", "paid"] },
              paymentCount: { type: "integer" },
              overdueCount: { type: "integer" },
              upcomingCount: { type: "integer" },
              nextDueDate: { type: "string", format: "date", nullable: true },
            },
          },
        },
      },
      VendorPaymentReminder: {
        type: "object",
        properties: {
          source: { type: "string", enum: ["expense", "contract"] },
          reminderType: { type: "string", enum: ["deposit", "payment", "final_payment"] },
          expenseId: { type: "string", format: "uuid", nullable: true },
          vendorId: { type: "string", format: "uuid" },
          vendorName: { type: "string" },
          serviceCategory: { type: "string", nullable: true },
          title: { type: "string" },
          dueDate: { type: "string", format: "date" },
          daysUntilDue: { type: "integer" },
          urgency: { type: "string", enum: ["overdue", "due_today", "urgent", "upcoming"] },
          paymentStatus: { type: "string", enum: ["unpaid", "deposit"] },
          totalAmount: { type: "number" },
          paidAmount: { type: "number" },
          remainingAmount: { type: "number" },
          message: { type: "string" },
        },
      },
      TaskTemplate: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string", example: "Trước lễ cưới 6–12 tháng" },
          milestone: {
            type: "string",
            enum: ["12m", "6m", "3m", "1m", "1w", "wedding_day"],
          },
          task_template_items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string", format: "uuid" },
                title: { type: "string" },
                offset_days: { type: "integer", example: -240 },
                category: { type: "string", nullable: true },
              },
            },
          },
        },
      },
      Task: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          assignee_id: { type: "string", format: "uuid", nullable: true },
          vendor_id: { type: "string", format: "uuid", nullable: true },
          title: { type: "string", example: "Đặt giữ chỗ địa điểm tổ chức tiệc cưới" },
          description: { type: "string", nullable: true },
          due_date: { type: "string", format: "date", nullable: true },
          priority: { type: "string", enum: ["low", "medium", "high"] },
          status: { type: "string", enum: ["todo", "in_progress", "done"] },
          category: { type: "string", nullable: true, example: "Địa điểm" },
          milestone: {
            type: "string",
            enum: ["12m", "6m", "3m", "1m", "1w", "wedding_day", "unscheduled"],
          },
          isOverdue: { type: "boolean" },
        },
      },
      TaskSummary: {
        type: "object",
        properties: {
          weddingId: { type: "string", format: "uuid" },
          weddingDate: { type: "string", format: "date", nullable: true },
          totalTasks: { type: "integer" },
          todoCount: { type: "integer" },
          inProgressCount: { type: "integer" },
          doneCount: { type: "integer" },
          overdueCount: { type: "integer" },
          dueSoonCount: { type: "integer" },
          completionPercent: { type: "number" },
          byMilestone: {
            type: "object",
            additionalProperties: {
              type: "object",
              properties: {
                total: { type: "integer" },
                done: { type: "integer" },
              },
            },
          },
          byCategory: {
            type: "object",
            additionalProperties: {
              type: "object",
              properties: {
                total: { type: "integer" },
                done: { type: "integer" },
              },
            },
          },
        },
      },
      Album: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          wedding_id: { type: "string", format: "uuid" },
          title: { type: "string", example: "Ảnh Pre-wedding Đà Lạt" },
          coverUrl: { type: "string", format: "uri", nullable: true },
          photoCount: { type: "integer" },
          approvedCount: { type: "integer" },
          pendingCount: { type: "integer" },
          reportedCount: { type: "integer" },
          photos: {
            type: "array",
            items: { $ref: "#/components/schemas/AlbumPhoto" },
          },
        },
      },
      AlbumPhoto: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          album_id: { type: "string", format: "uuid" },
          url: { type: "string", format: "uri" },
          publicId: { type: "string", nullable: true },
          caption: { type: "string", nullable: true },
          is_approved: { type: "boolean" },
          uploaded_by_guest_id: { type: "string", format: "uuid", nullable: true },
          uploadedByName: { type: "string", nullable: true },
          openReportsCount: { type: "integer" },
        },
      },
      PhotoReport: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          photo_id: { type: "string", format: "uuid" },
          reporter_name: { type: "string", nullable: true },
          reason: { type: "string" },
          status: { type: "string", enum: ["open", "resolved", "dismissed"] },
          created_at: { type: "string", format: "date-time" },
        },
      },
      AuditLog: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          action: { type: "string", example: "ADMIN_UPDATE_AI_SETTINGS" },
          entity_type: { type: "string", example: "system_settings" },
          entity_id: { type: "string", format: "uuid", nullable: true },
          old_value: { type: "object", nullable: true, additionalProperties: true },
          new_value: { type: "object", nullable: true, additionalProperties: true },
          created_at: { type: "string", format: "date-time" },
          actor: {
            type: "object",
            nullable: true,
            properties: {
              id: { type: "string", format: "uuid" },
              full_name: { type: "string" },
              email: { type: "string", format: "email" },
              role: { type: "string" },
            },
          },
        },
      },
      AdminOverview: {
        type: "object",
        properties: {
          kpis: { type: "object", additionalProperties: true },
          systemStatus: {
            type: "object",
            properties: {
              apiHealthy: { type: "boolean" },
              aiChatbotEnabled: { type: "boolean" },
              reason: { type: "string" },
              aiMonthlyBudgetVnd: { type: "number" },
              aiDailyTokenLimit: { type: "integer" },
            },
          },
          trend7d: { type: "array", items: { type: "object" } },
          latestOrders: { type: "array", items: { type: "object" } },
          latestWeddings: { type: "array", items: { type: "object" } },
        },
      },
      AdminAiOps: {
        type: "object",
        properties: {
          killSwitch: {
            type: "object",
            properties: {
              enabled: { type: "boolean" },
              reason: { type: "string" },
              updatedAt: { type: "string", format: "date-time", nullable: true },
            },
          },
          budget: {
            type: "object",
            properties: {
              monthlyBudgetVnd: { type: "number" },
              estimatedCostVnd: { type: "number" },
              totalCostUsd: { type: "number" },
              budgetPercent: { type: "integer" },
              dailyTokenLimit: { type: "integer" },
              todayTokens: { type: "integer" },
            },
          },
          totals: { type: "object", additionalProperties: true },
          byModel: { type: "array", items: { type: "object" } },
          recentUsage: { type: "array", items: { type: "object" } },
          recentTools: { type: "array", items: { type: "object" } },
        },
      },
      SystemSetting: {
        type: "object",
        properties: {
          key: { type: "string", example: "ai_chatbot_enabled" },
          value: { type: "string", example: "true" },
          updated_at: { type: "string", format: "date-time" },
          updatedBy: { type: "object", nullable: true, additionalProperties: true },
        },
      },
      InvitationTemplate: {
        type: "object",
        properties: {
          id: { type: "string", format: "uuid" },
          name: { type: "string" },
          preview_url: { type: "string" },
          layout_config: { type: "object", additionalProperties: true },
          is_active: { type: "boolean" },
          usageCount: { type: "integer" },
        },
      },
    },
  },
  paths: {
    "/api/health": {
      get: {
        tags: ["System"],
        summary: "Kiểm tra kết nối API & Neon PostgreSQL",
        responses: {
          200: { description: "API hoạt động bình thường" },
          500: { description: "Lỗi kết nối cơ sở dữ liệu" },
        },
      },
    },
    "/api/docs.json": {
      get: {
        tags: ["System"],
        summary: "Lấy tài liệu OpenAPI 3.0.3 dạng JSON",
        responses: {
          200: { description: "Đặc tả OpenAPI 3.0.3 JSON" },
        },
      },
    },
    "/api/auth/register": {
      post: {
        tags: ["Auth"],
        summary: "Đăng ký tài khoản mới",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password", "full_name"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 6 },
                  full_name: { type: "string", minLength: 2 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Đăng ký thành công, trả về user & JWT token" },
          400: { description: "Dữ liệu không hợp lệ" },
          409: { description: "Email đã tồn tại" },
        },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Auth"],
        summary: "Đăng nhập bằng email & mật khẩu",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Đăng nhập thành công" },
          401: { description: "Sai thông tin đăng nhập" },
        },
      },
    },
    "/api/auth/me": {
      get: {
        tags: ["Auth"],
        summary: "Lấy thông tin tài khoản hiện tại",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Thông tin người dùng đang đăng nhập" },
          401: { description: "Chưa đăng nhập hoặc token hết hạn" },
        },
      },
    },
    "/api/auth/change-password": {
      patch: {
        tags: ["Auth"],
        summary: "Đổi mật khẩu tài khoản",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["currentPassword", "newPassword"],
                properties: {
                  currentPassword: { type: "string" },
                  newPassword: { type: "string", minLength: 6 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Đổi mật khẩu thành công" },
          400: { description: "Mật khẩu cũ không đúng hoặc mật khẩu mới yếu" },
        },
      },
    },
    "/api/auth/forgot-password": {
      post: {
        tags: ["Auth"],
        summary: "Yêu cầu khôi phục mật khẩu",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email"],
                properties: { email: { type: "string", format: "email" } },
              },
            },
          },
        },
        responses: {
          200: { description: "Đã xử lý yêu cầu đặt lại mật khẩu" },
        },
      },
    },
    "/api/auth/reset-password": {
      post: {
        tags: ["Auth"],
        summary: "Đặt lại mật khẩu mới bằng reset token",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["token", "newPassword"],
                properties: {
                  token: { type: "string" },
                  newPassword: { type: "string", minLength: 6 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Đặt lại mật khẩu thành công" },
          400: { description: "Token không hợp lệ hoặc đã hết hạn" },
        },
      },
    },
    "/api/auth/admin-only": {
      get: {
        tags: ["Auth"],
        summary: "Xác thực quyền lớp 2 (Admin Only RBAC guard)",
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: "Xác thực thành công vai trò Quản trị viên" },
          401: { description: "Chưa đăng nhập" },
          403: { description: "Tài khoản không có quyền Quản trị viên" },
        },
      },
    },
    "/api/weddings": {
      get: {
        tags: ["Weddings"],
        summary: "Danh sách hồ sơ đám cưới (sở hữu hoặc là cộng tác viên)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "status", in: "query", schema: { type: "string" } },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10 } },
        ],
        responses: {
          200: { description: "Danh sách hồ sơ đám cưới & phân trang" },
        },
      },
      post: {
        tags: ["Weddings"],
        summary: "Tạo hồ sơ đám cưới mới",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  title: { type: "string" },
                  bride_name: { type: "string" },
                  groom_name: { type: "string" },
                  wedding_date: { type: "string", format: "date" },
                  venue_name: { type: "string" },
                  venue_address: { type: "string" },
                  slug: { type: "string" },
                  total_budget: { type: "number" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tạo hồ sơ đám cưới thành công" },
        },
      },
    },
    "/api/weddings/{id}": {
      get: {
        tags: ["Weddings"],
        summary: "Chi tiết hồ sơ đám cưới",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Chi tiết hồ sơ đám cưới" },
          403: { description: "Không có quyền truy cập" },
          404: { description: "Không tìm thấy hồ sơ" },
        },
      },
      patch: {
        tags: ["Weddings"],
        summary: "Cập nhật hồ sơ đám cưới (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Cập nhật thành công" },
          403: { description: "Không có quyền chỉnh sửa" },
        },
      },
      delete: {
        tags: ["Weddings"],
        summary: "Xoá hồ sơ đám cưới (owner/admin)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Đã xoá hồ sơ đám cưới" },
        },
      },
    },
    "/api/weddings/{id}/members": {
      get: {
        tags: ["Weddings"],
        summary: "Danh sách chủ sở hữu & cộng tác viên",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Danh sách thành viên" } },
      },
      post: {
        tags: ["Weddings"],
        summary: "Mời cộng tác viên (editor hoặc viewer)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email"],
                properties: {
                  email: { type: "string", format: "email" },
                  role: { type: "string", enum: ["editor", "viewer"], default: "editor" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Đã mời cộng tác viên" },
          409: { description: "Đã là cộng tác viên" },
        },
      },
    },
    "/api/weddings/{id}/members/{userId}": {
      delete: {
        tags: ["Weddings"],
        summary: "Gỡ quyền cộng tác viên",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "userId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã gỡ quyền cộng tác viên" } },
      },
    },
    "/api/weddings/{id}/features": {
      get: {
        tags: ["Weddings"],
        summary: "Lấy toàn bộ 7 mục cấu hình tính năng cưới",
        description:
          "Vai trò viewer sẽ tự động nhận bản đã che giấu PII trong collect_contacts (SĐT, email, địa chỉ, inviteToken) và ẩn mật khẩu sự kiện/RSVP.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Dữ liệu 7 mục cấu hình tính năng" } },
      },
    },
    "/api/weddings/{id}/features/{section}": {
      patch: {
        tags: ["Weddings"],
        summary: "Cập nhật một mục cấu hình tính năng cưới (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          {
            name: "section",
            in: "path",
            required: true,
            schema: {
              type: "string",
              enum: [
                "website_config",
                "collect_contacts",
                "rsvp_config",
                "messaging_config",
                "travel_config",
                "stationery_config",
                "registry_config",
              ],
            },
          },
        ],
        responses: {
          200: { description: "Đã lưu cấu hình" },
          400: { description: "Section không hợp lệ" },
          403: { description: "Viewer không có quyền chỉnh sửa" },
        },
      },
    },
    "/api/weddings/{id}/send-email": {
      post: {
        tags: ["Weddings"],
        summary: "Gửi thư mời HTML cá nhân hoá qua Gmail SMTP (Nodemailer)",
        description:
          "Gửi tách biệt từng email theo từng khách mời (tránh lộ danh sách email qua trường To/CC), thoát mã HTML chống XSS, tự gắn link RSVP cá nhân và che giấu email khi ghi nhận audit_logs.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/SendEmailPayload" },
            },
          },
        },
        responses: {
          200: { description: "Đã gửi email thành công" },
          400: { description: "Không có địa chỉ email hợp lệ" },
          403: { description: "Viewer hoặc người ngoài không có quyền gửi" },
          502: { description: "Lỗi kết nối SMTP" },
        },
      },
    },
    "/api/weddings/public/site/{slug}": {
      get: {
        tags: ["Public Wedding"],
        summary: "Xem Website cưới công khai theo slug",
        description:
          "Ẩn mật khẩu sự kiện/RSVP, ẩn danh sách guestList/submissions/answers công khai; nếu bật khoá mật khẩu sẽ chỉ trả trạng thái locked: true.",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Dữ liệu trang cưới công khai" },
          404: { description: "Không tìm thấy trang đám cưới" },
          429: { description: "Vượt giới hạn tần suất yêu cầu" },
        },
      },
    },
    "/api/weddings/public/site/{slug}/verify-password": {
      post: {
        tags: ["Public Wedding"],
        summary: "Xác thực mật khẩu Website cưới công khai",
        description: "Áp dụng giới hạn tối đa 15 lần thử / 15 phút theo IP để chống dò mật khẩu.",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["password"],
                properties: { password: { type: "string" } },
              },
            },
          },
        },
        responses: {
          200: { description: "Xác thực thành công và mở khoá nội dung" },
          401: { description: "Mật khẩu không chính xác" },
          429: { description: "Thử quá nhiều lần" },
        },
      },
    },
    "/api/weddings/public/invitation": {
      get: {
        tags: ["Public Wedding"],
        summary: "Tải thông tin thiệp cưới công khai theo weddingId hoặc slug",
        parameters: [
          { name: "weddingId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "slug", in: "query", schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Thông tin thiệp cưới công khai" },
          400: { description: "Thiếu tham số hoặc UUID không hợp lệ" },
          404: { description: "Không tìm thấy thiệp cưới" },
        },
      },
    },
    "/api/weddings/public/contact/{slug}": {
      get: {
        tags: ["Public Wedding"],
        summary: "Lấy biểu mẫu thu thập liên hệ công khai (ẩn PII khách đã gửi)",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Thông tin biểu mẫu thu thập liên hệ" },
          404: { description: "Không tìm thấy hồ sơ đám cưới" },
        },
      },
      post: {
        tags: ["Public Wedding"],
        summary: "Khách tự gửi thông tin liên hệ",
        description:
          "Validate & chuẩn hoá SĐT/email, đồng bộ bảng guests. Phản hồi công khai trả bản guest & submission đã che giấu SĐT/email/địa chỉ và không trả invite_token.",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string" },
                  phone: { type: "string" },
                  email: { type: "string", format: "email" },
                  address: { type: "string" },
                  wishes: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Gửi thông tin liên hệ thành công (PII trong phản hồi được che giấu)" },
          400: { description: "Thiếu tên hoặc SĐT/email sai định dạng" },
          403: { description: "Link thu thập liên hệ đang đóng" },
          429: { description: "Vượt giới hạn tần suất" },
        },
      },
    },
    "/api/weddings/public/rsvp/{slug}": {
      get: {
        tags: ["Public Wedding"],
        summary: "Lấy cấu hình cổng xác nhận RSVP công khai",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Cấu hình RSVP (đã ẩn rsvpPassword và answers)" },
          404: { description: "Không tìm thấy hồ sơ đám cưới" },
        },
      },
      post: {
        tags: ["Public Wedding"],
        summary: "Khách xác nhận tham dự RSVP công khai theo slug",
        description:
          "Kiểm tra trạng thái mở cổng, hạn chót RSVP, mật khẩu RSVP và tuỳ chọn chỉ nhận khách có sẵn trong danh sách. Phản hồi trả bản guest đã che giấu PII và không trả invite_token để chống lộ dữ liệu khách khác.",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["guestName"],
                properties: {
                  guestName: { type: "string" },
                  email: { type: "string", format: "email" },
                  phone: { type: "string" },
                  attending: { type: "boolean", default: true },
                  companions: { type: "integer", minimum: 0, maximum: 10 },
                  meal: { type: "string" },
                  allergy: { type: "string" },
                  note: { type: "string" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Xác nhận RSVP thành công" },
          400: { description: "Dữ liệu không hợp lệ" },
          401: { description: "Sai mật khẩu RSVP" },
          403: { description: "Cổng RSVP đóng, quá hạn hoặc ngoài danh sách mời" },
          429: { description: "Vượt giới hạn tần suất" },
        },
      },
    },
    "/api/guests/invitation/{token}": {
      get: {
        tags: ["Guests"],
        summary: "Tra cứu thiệp mời cá nhân theo token mời riêng (Public, đã bảo vệ PII)",
        description:
          "Trả thông tin thiệp & khách mời đã tối thiểu hoá PII (che giấu SĐT/email, không trả invite_token, đặt Cache-Control: no-store, Referrer-Policy: no-referrer, và ẩn token trong log server).",
        parameters: [
          { name: "token", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: {
            description: "Thông tin thiệp mời đã che giấu PII",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: { type: "string", example: "success" },
                    data: {
                      type: "object",
                      properties: {
                        guest: { $ref: "#/components/schemas/PublicGuestMasked" },
                      },
                    },
                  },
                },
              },
            },
          },
          400: { description: "Định dạng token mời không hợp lệ" },
          404: { description: "Không tìm thấy thiệp mời" },
          429: { description: "Vượt giới hạn tần suất" },
        },
      },
    },
    "/api/guests/rsvp/{token}": {
      patch: {
        tags: ["Guests"],
        summary: "Khách mời xác nhận tham dự RSVP theo token mời riêng (Public, đã bảo vệ PII)",
        description:
          "Kiểm tra giới hạn max_companions + 1, lưu lịch sử vào rsvp_responses và trả về dữ liệu khách mời đã che giấu PII.",
        parameters: [
          { name: "token", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["rsvp_status"],
                properties: {
                  rsvp_status: { type: "string", enum: ["accepted", "attending", "declined"] },
                  attending_count: { type: "integer", minimum: 0, maximum: 20 },
                  dietary_note: { type: "string", maxLength: 255 },
                  wish_message: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Xác nhận RSVP thành công (PII được che giấu)" },
          400: { description: "Token sai định dạng hoặc vượt quá số người cho phép" },
          404: { description: "Không tìm thấy thiệp mời" },
          429: { description: "Vượt giới hạn tần suất" },
        },
      },
    },
    "/api/guests/stats": {
      get: {
        tags: ["Guests"],
        summary: "Thống kê tổng quan khách mời theo trạng thái RSVP",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: {
            description: "Số liệu thống kê khách mời",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GuestStats" },
              },
            },
          },
        },
      },
    },
    "/api/guests/groups": {
      get: {
        tags: ["Guests"],
        summary: "Danh sách nhóm khách mời của đám cưới",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Danh sách nhóm khách mời" } },
      },
      post: {
        tags: ["Guests"],
        summary: "Tạo nhóm khách mời mới (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "name"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  name: { type: "string", maxLength: 100 },
                  side: { type: "string", enum: ["groom", "bride", "both"], default: "both" },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Tạo nhóm thành công" } },
      },
    },
    "/api/guests/groups/{groupId}": {
      patch: {
        tags: ["Guests"],
        summary: "Cập nhật nhóm khách mời",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "groupId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật nhóm thành công" } },
      },
      delete: {
        tags: ["Guests"],
        summary: "Xoá nhóm khách mời (tự gỡ group_id trên khách về null)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "groupId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Xoá nhóm thành công" } },
      },
    },
    "/api/guests": {
      get: {
        tags: ["Guests"],
        summary: "Danh sách khách mời (lọc nhóm/RSVP, tìm kiếm, phân trang)",
        description:
          "Áp dụng phân quyền tối thiểu theo Luật 2025: cộng tác viên viewer nhận danh sách đã che giấu SĐT/email và không kèm invite_token.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "group_id", in: "query", schema: { type: "string", format: "uuid" } },
          {
            name: "rsvp_status",
            in: "query",
            schema: { type: "string", enum: ["pending", "accepted", "attending", "declined"] },
          },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
        ],
        responses: { 200: { description: "Danh sách khách mời & phân trang" } },
      },
      post: {
        tags: ["Guests"],
        summary: "Thêm khách mời mới (validate SĐT & sinh invite_token 64 hex)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "full_name"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  full_name: { type: "string", maxLength: 100 },
                  phone: { type: "string", nullable: true },
                  email: { type: "string", format: "email", nullable: true },
                  group_id: { type: "string", format: "uuid", nullable: true },
                  max_companions: { type: "integer", minimum: 0, maximum: 10, default: 0 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tạo khách mời thành công" },
          400: { description: "Dữ liệu hoặc SĐT không hợp lệ" },
          403: { description: "Viewer không có quyền tạo khách mời" },
        },
      },
    },
    "/api/guests/{id}": {
      get: {
        tags: ["Guests"],
        summary: "Chi tiết khách mời (viewer nhận bản đã che giấu PII)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Thông tin khách mời" },
          404: { description: "Không tìm thấy khách mời" },
        },
      },
      put: {
        tags: ["Guests"],
        summary: "Cập nhật thông tin khách mời (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật khách mời thành công" } },
      },
      delete: {
        tags: ["Guests"],
        summary: "Xoá khách mời & xoá dây chuyền PII (Quyền xoá dữ liệu — Luật 2025)",
        description:
          "Xoá bản ghi khách mời (cascade rsvp_responses), đồng thời làm sạch PII tương ứng khỏi wedding_feature_configs (collect_contacts & rsvp_config) và ghi vết ẩn danh DELETE_GUEST_PII trong audit_logs.",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xoá khách mời và làm sạch PII liên quan" } },
      },
    },
    "/api/uploads/images": {
      get: {
        tags: ["Uploads"],
        summary: "Liệt kê ảnh theo thư mục trên Cloudinary",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "folder", in: "query", schema: { type: "string", default: "everweb/images" } },
        ],
        responses: { 200: { description: "Danh sách ảnh Cloudinary" } },
      },
    },
    "/api/uploads/image": {
      post: {
        tags: ["Uploads"],
        summary: "Tải lên 1 ảnh (JPG/PNG/WEBP/GIF, tối đa 5MB)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["image"],
                properties: {
                  image: { type: "string", format: "binary" },
                  folder: { type: "string", default: "everweb/general" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tải ảnh lên thành công" },
          400: { description: "Sai định dạng hoặc vượt quá 5MB" },
        },
      },
      delete: {
        tags: ["Uploads"],
        summary: "Xoá ảnh trên Cloudinary theo publicId",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["publicId"],
                properties: { publicId: { type: "string" } },
              },
            },
          },
        },
        responses: { 200: { description: "Đã xoá ảnh trên Cloudinary" } },
      },
    },
    "/api/feedbacks": {
      post: {
        tags: ["Feedbacks"],
        summary: "Gửi góp ý người dùng",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["category", "message"],
                properties: {
                  category: { type: "string" },
                  message: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Gửi góp ý thành công" },
          400: { description: "Thiếu loại góp ý hoặc nội dung" },
        },
      },
    },
    "/api/tables/summary": {
      get: {
        tags: ["Tables"],
        summary: "Thống kê tổng quan bàn tiệc, sức chứa và số khách đã/chưa xếp chỗ",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: {
            description: "Thống kê sơ đồ bàn tiệc",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/SeatingSummary" },
              },
            },
          },
        },
      },
    },
    "/api/tables/unassigned-guests": {
      get: {
        tags: ["Tables"],
        summary: "Danh sách khách mời chưa được xếp bàn (viewer nhận bản che giấu PII)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "group_id", in: "query", schema: { type: "string", format: "uuid" } },
          {
            name: "rsvp_status",
            in: "query",
            schema: { type: "string", enum: ["pending", "accepted", "attending", "declined"] },
          },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: { 200: { description: "Danh sách khách mời chưa xếp chỗ kèm suggestedSeatCount" } },
      },
    },
    "/api/tables/positions": {
      patch: {
        tags: ["Tables"],
        summary: "Cập nhật hàng loạt vị trí (pos_x, pos_y) sơ đồ bàn tiệc",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "positions"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  positions: {
                    type: "array",
                    items: {
                      type: "object",
                      required: ["id", "pos_x", "pos_y"],
                      properties: {
                        id: { type: "string", format: "uuid" },
                        pos_x: { type: "number" },
                        pos_y: { type: "number" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Cập nhật tọa độ sơ đồ bàn thành công" },
          404: { description: "Có bàn không thuộc sự kiện" },
        },
      },
    },
    "/api/tables/auto-assign": {
      post: {
        tags: ["Tables"],
        summary: "Tự động xếp khách mời vào bàn tiệc theo nhóm khách (group_id)",
        description:
          "Gom nhóm khách mời chưa có chỗ theo group_id (ưu tiên xếp cùng bàn với thành viên cùng nhóm, không bao giờ vượt sức chứa capacity). Mặc định bỏ qua khách đã từ chối (declined).",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  group_id: { type: "string", format: "uuid", nullable: true },
                  only_attending: { type: "boolean", default: false },
                  include_declined: { type: "boolean", default: false },
                  reset_existing: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Kết quả tự động xếp chỗ kèm danh sách khách chưa đủ ghế (nếu có)" },
          400: { description: "Chưa có bàn tiệc hoặc dữ liệu không hợp lệ" },
          403: { description: "Không có quyền chỉnh sửa" },
        },
      },
    },
    "/api/tables": {
      get: {
        tags: ["Tables"],
        summary: "Lấy danh sách bàn tiệc kèm danh sách khách đã xếp (viewer nhận bản che giấu PII)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Danh sách bàn tiệc và chỗ ngồi" } },
      },
      post: {
        tags: ["Tables"],
        summary: "Tạo bàn tiệc mới (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "name", "capacity"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  name: { type: "string", maxLength: 50, example: "Bàn 01 (VIP)" },
                  capacity: { type: "integer", minimum: 1, maximum: 100, example: 10 },
                  shape: {
                    type: "string",
                    enum: ["round", "rectangle", "square", "oval", "long"],
                    default: "round",
                  },
                  menu: { type: "string", maxLength: 255, nullable: true, example: "Thực đơn mặn VIP 1" },
                  pos_x: { type: "number", default: 0 },
                  pos_y: { type: "number", default: 0 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tạo bàn tiệc thành công" },
          409: { description: "Trùng tên bàn trong cùng đám cưới" },
        },
      },
    },
    "/api/tables/{id}": {
      get: {
        tags: ["Tables"],
        summary: "Chi tiết một bàn tiệc và danh sách khách ngồi tại bàn",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Thông tin chi tiết bàn tiệc" },
          404: { description: "Không tìm thấy bàn tiệc" },
        },
      },
      patch: {
        tags: ["Tables"],
        summary: "Cập nhật tên, sức chứa, hình dạng hoặc tọa độ bàn tiệc",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Cập nhật bàn tiệc thành công" },
          400: { description: "Sức chứa mới nhỏ hơn số ghế đang sử dụng" },
          409: { description: "Trùng tên bàn trong cùng sự kiện" },
        },
      },
      delete: {
        tags: ["Tables"],
        summary: "Xoá bàn tiệc (tự gỡ chỗ ngồi của khách thuộc bàn đó)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xoá bàn tiệc" } },
      },
    },
    "/api/tables/{id}/seats": {
      post: {
        tags: ["Tables"],
        summary: "Xếp khách mời vào bàn tiệc (hỗ trợ kiểm tra sức chứa & cờ move chuyển bàn)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["guest_id"],
                properties: {
                  guest_id: { type: "string", format: "uuid" },
                  seat_count: { type: "integer", minimum: 1, maximum: 20 },
                  move: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Xếp chỗ ngồi thành công" },
          400: { description: "Không đủ chỗ trống hoặc khách không thuộc sự kiện" },
          409: { description: "Khách đã có chỗ ngồi (khi move=false)" },
        },
      },
    },
    "/api/tables/{id}/seats/{guestId}": {
      delete: {
        tags: ["Tables"],
        summary: "Gỡ một khách mời khỏi bàn tiệc theo tableId & guestId",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "guestId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Đã gỡ khách khỏi bàn" },
          404: { description: "Khách không có trong bàn này" },
        },
      },
    },
    "/api/tables/seats/{assignmentId}": {
      patch: {
        tags: ["Tables"],
        summary: "Đổi bàn đích (table_id) hoặc cập nhật số ghế (seat_count) cho bản ghi xếp chỗ",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "assignmentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  table_id: { type: "string", format: "uuid" },
                  seat_count: { type: "integer", minimum: 1, maximum: 20 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Cập nhật chỗ ngồi thành công" },
          400: { description: "Bàn đích không đủ chỗ trống hoặc không thuộc cùng sự kiện" },
        },
      },
      delete: {
        tags: ["Tables"],
        summary: "Gỡ chỗ ngồi theo assignmentId",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "assignmentId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã gỡ khách khỏi bàn" } },
      },
    },
    "/api/budgets/templates": {
      get: {
        tags: ["Budgets"],
        summary: "Lấy danh mục ngân sách mẫu chuẩn Việt Nam, 3 gói gợi ý & ngưỡng cảnh báo (85% / 100%)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Danh sách mẫu phân bổ ngân sách" } },
      },
    },
    "/api/budgets/summary": {
      get: {
        tags: ["Budgets"],
        summary: "Tổng quan ngân sách cưới, tiến độ chi tiêu theo danh mục & cảnh báo vượt hạn mức",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: {
            description: "Báo cáo tổng quan ngân sách & cảnh báo",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/BudgetSummary" },
              },
            },
          },
        },
      },
    },
    "/api/budgets/alerts": {
      get: {
        tags: ["Budgets"],
        summary: "Danh sách cảnh báo ngân sách chạm/vượt ngưỡng (≥ 85% warning, ≥ 100% exceeded)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Danh sách cảnh báo tổng thể & theo từng danh mục" } },
      },
    },
    "/api/budgets/total": {
      patch: {
        tags: ["Budgets"],
        summary: "Cập nhật tổng hạn mức ngân sách cưới (weddings.total_budget)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "total_budget"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  total_budget: { type: "number", minimum: 0, example: 350000000 },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Cập nhật tổng ngân sách & trả về summary mới nhất" } },
      },
    },
    "/api/budgets/categories/init": {
      post: {
        tags: ["Budgets"],
        summary: "Khởi tạo nhanh các danh mục ngân sách theo mẫu chuẩn (economy / standard / luxury)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  total_budget: { type: "number", minimum: 0 },
                  tier: { type: "string", enum: ["economy", "standard", "luxury"], default: "standard" },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Khởi tạo danh mục ngân sách thành công" } },
      },
    },
    "/api/budgets/categories": {
      get: {
        tags: ["Budgets"],
        summary: "Danh sách danh mục ngân sách kèm mức sử dụng % và trạng thái cảnh báo",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Danh sách danh mục ngân sách" } },
      },
      post: {
        tags: ["Budgets"],
        summary: "Tạo danh mục ngân sách mới (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "name"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  name: { type: "string", maxLength: 100 },
                  planned_amount: { type: "number", minimum: 0, default: 0 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tạo danh mục thành công" },
          409: { description: "Trùng tên danh mục trong cùng sự kiện" },
        },
      },
    },
    "/api/budgets/categories/{id}": {
      patch: {
        tags: ["Budgets"],
        summary: "Cập nhật tên hoặc hạn mức dự kiến của danh mục ngân sách",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật thành công kèm budgetAlerts mới nhất" } },
      },
      delete: {
        tags: ["Budgets"],
        summary: "Xoá danh mục ngân sách (chặn 409 nếu còn khoản chi)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Xoá danh mục thành công" },
          409: { description: "Danh mục đang có khoản chi" },
        },
      },
    },
    "/api/budgets/expenses": {
      get: {
        tags: ["Budgets"],
        summary: "Danh sách khoản chi cưới (lọc theo danh mục, nhà cung cấp, trạng thái thanh toán, tìm kiếm & phân trang)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "category_id", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "vendor_id", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "payment_status", in: "query", schema: { type: "string", enum: ["unpaid", "deposit", "paid"] } },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 20 } },
        ],
        responses: { 200: { description: "Danh sách khoản chi & phân trang" } },
      },
      post: {
        tags: ["Budgets"],
        summary: "Thêm khoản chi mới & tự động kiểm tra cảnh báo vượt hạn mức (≥ 85% / ≥ 100%)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "category_id", "title"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  category_id: { type: "string", format: "uuid" },
                  vendor_id: { type: "string", format: "uuid", nullable: true },
                  title: { type: "string", maxLength: 255 },
                  estimated_amount: { type: "number", minimum: 0, default: 0 },
                  actual_amount: { type: "number", minimum: 0, default: 0 },
                  paid_amount: { type: "number", minimum: 0, default: 0 },
                  due_date: { type: "string", format: "date", nullable: true },
                  payment_status: { type: "string", enum: ["unpaid", "deposit", "paid"] },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Thêm khoản chi thành công, trả kèm budgetAlerts & tạo notification nếu vượt ngưỡng" },
        },
      },
    },
    "/api/budgets/expenses/{id}": {
      get: {
        tags: ["Budgets"],
        summary: "Chi tiết một khoản chi",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Thông tin khoản chi" } },
      },
      patch: {
        tags: ["Budgets"],
        summary: "Cập nhật khoản chi & đánh giá lại cảnh báo hạn mức",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật khoản chi thành công kèm budgetAlerts" } },
      },
      delete: {
        tags: ["Budgets"],
        summary: "Xoá khoản chi",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Xoá khoản chi thành công" } },
      },
    },
    "/api/ai/chat": {
      post: {
        tags: ["AI Chatbot"],
        summary: "Trò chuyện nhanh với Chatbot AI 2 chế độ (Khách mời 24/7 & Trợ lý cặp đôi) + Che PII",
        description:
          "Tự động tách chế độ guest (khi không có JWT hoặc mode=guest) vs owner (có JWT và có quyền trên sự kiện). Lọc câu hỏi ngoài phạm vi/Prompt Injection và che toàn bộ SĐT, Email, STK ngân hàng, CCCD trước khi gửi sang LLM.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  message: { type: "string", example: "Gợi ý phân bổ ngân sách cưới 300 triệu tại TP.HCM" },
                  messages: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        role: { type: "string", enum: ["user", "assistant"] },
                        content: { type: "string" },
                      },
                    },
                  },
                  weddingId: { type: "string", format: "uuid", nullable: true },
                  weddingSlug: { type: "string", nullable: true },
                  mode: { type: "string", enum: ["owner", "guest"] },
                  model: { type: "string" },
                  temperature: { type: "number", minimum: 0, maximum: 2 },
                  maxTokens: { type: "integer", minimum: 64, maximum: 4096 },
                },
              },
            },
          },
        },
        responses: {
          200: {
            description: "Phản hồi từ Chatbot AI kèm trạng thái Guardrail & PII Protection",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AiChatResponse" },
              },
            },
          },
          403: { description: "Không có quyền truy cập dữ liệu nội bộ của đám cưới khác" },
          429: { description: "Vượt giới hạn tần suất hoặc hạn mức token ngày" },
          503: { description: "Trợ lý AI đang tạm tắt bởi Quản trị viên (Kill-switch)" },
        },
      },
    },
    "/api/ai/session-chat": {
      post: {
        tags: ["AI Chatbot"],
        summary: "Chat theo phiên có lưu lịch sử (chat_sessions, chat_messages, llm_usage_logs)",
        description:
          "Hỗ trợ cả khách mời (mode=guest theo weddingSlug/weddingId) và cặp đôi (mode=owner theo JWT). Tự che PII trước khi gọi LLM và ghi nhận chi phí token vào llm_usage_logs.",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["message"],
                properties: {
                  sessionId: { type: "string", format: "uuid", nullable: true },
                  weddingId: { type: "string", format: "uuid", nullable: true },
                  weddingSlug: { type: "string", nullable: true },
                  guestId: { type: "string", format: "uuid", nullable: true },
                  mode: { type: "string", enum: ["owner", "guest"] },
                  message: { type: "string", example: "Tiệc cưới bắt đầu lúc mấy giờ và địa chỉ ở đâu?" },
                  model: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Phản hồi AI đã lưu vào phiên trò chuyện và ghi log token" },
          403: { description: "Không có quyền truy cập phiên hoặc đám cưới" },
          404: { description: "Không tìm thấy sự kiện cưới hoặc phiên trò chuyện" },
        },
      },
    },
    "/api/ai/sessions": {
      get: {
        tags: ["AI Chatbot"],
        summary: "Liệt kê các phiên trò chuyện AI của tài khoản hiện tại (cô lập theo user)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "weddingId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "mode", in: "query", schema: { type: "string", enum: ["owner", "guest"] } },
          { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
        ],
        responses: { 200: { description: "Danh sách phiên trò chuyện" } },
      },
      post: {
        tags: ["AI Chatbot"],
        summary: "Khởi tạo phiên trò chuyện AI mới",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  weddingId: { type: "string", format: "uuid" },
                  weddingSlug: { type: "string" },
                  mode: { type: "string", enum: ["owner", "guest"], default: "owner" },
                  title: { type: "string" },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã tạo phiên trò chuyện mới" } },
      },
      delete: {
        tags: ["AI Chatbot"],
        summary: "Xóa toàn bộ phiên trò chuyện AI của tài khoản hiện tại",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "weddingId", in: "query", schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa các phiên trò chuyện" } },
      },
    },
    "/api/ai/sessions/{sessionId}": {
      get: {
        tags: ["AI Chatbot"],
        summary: "Xem chi tiết tin nhắn của một phiên trò chuyện AI",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "sessionId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Chi tiết phiên trò chuyện và danh sách tin nhắn" },
          403: { description: "Không có quyền xem phiên của tài khoản khác" },
          404: { description: "Không tìm thấy phiên" },
        },
      },
      delete: {
        tags: ["AI Chatbot"],
        summary: "Xóa một phiên trò chuyện AI",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "sessionId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa phiên trò chuyện" } },
      },
    },
    "/api/ai/prompt": {
      get: {
        tags: ["AI Chatbot"],
        summary: "Xem trước System Prompt đã nhúng ngữ cảnh sự kiện & che PII",
        parameters: [
          { name: "weddingId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "weddingSlug", in: "query", schema: { type: "string" } },
          { name: "mode", in: "query", schema: { type: "string", enum: ["owner", "guest"] } },
        ],
        responses: { 200: { description: "System Prompt đã được làm sạch PII" } },
      },
    },
    "/api/ai/tools/execute": {
      post: {
        tags: ["AI Chatbot"],
        summary: "Thực thi hoặc hủy bản ghi nháp từ AI Tool Calling (EW-90 — Draft & Confirm)",
        description:
          "Chỉ cho phép tài khoản đã đăng nhập ở chế độ owner với quyền ghi (owner/editor/admin). Mọi thao tác ghi (add_guest_draft, add_expense_draft, update_wedding_draft, add_task_draft) bắt buộc confirmedByUser = true và ghi vết vào chat_tool_logs (đã che PII).",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["toolName", "weddingId"],
                properties: {
                  toolName: {
                    type: "string",
                    enum: [
                      "add_guest_draft",
                      "add_expense_draft",
                      "update_wedding_draft",
                      "add_task_draft",
                    ],
                  },
                  weddingId: { type: "string", format: "uuid" },
                  sessionId: { type: "string", format: "uuid" },
                  toolLogId: { type: "string", format: "uuid" },
                  confirmedByUser: { type: "boolean", example: true },
                  action: { type: "string", enum: ["execute", "cancel"], default: "execute" },
                  input: { type: "object", additionalProperties: true },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Thực thi hoặc hủy bản ghi nháp thành công và đã ghi chat_tool_logs" },
          400: { description: "Thiếu xác nhận confirmedByUser = true hoặc dữ liệu không hợp lệ" },
          401: { description: "Chưa đăng nhập" },
          403: { description: "Chế độ Guest hoặc vai trò Viewer không có quyền ghi" },
        },
      },
    },
    "/api/ai/tools/logs": {
      get: {
        tags: ["AI Chatbot"],
        summary: "Tra cứu nhật ký Tool Calling (chat_tool_logs) và thống kê llm_usage_logs (EW-90)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "weddingId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "sessionId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "limit", in: "query", schema: { type: "integer", default: 30 } },
        ],
        responses: {
          200: { description: "Danh sách chat_tool_logs và tổng hợp llm_usage_logs" },
          401: { description: "Chưa đăng nhập" },
          403: { description: "Không có quyền truy cập sự kiện" },
        },
      },
    },
    "/api/ai/training/prompts": {
      get: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Liệt kê lịch sử phiên bản System Prompt (chatbot_prompts — EW-91)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "mode", in: "query", schema: { type: "string", enum: ["owner", "guest"] } },
        ],
        responses: { 200: { description: "Danh sách các phiên bản System Prompt" }, 403: { description: "Chỉ dành cho Admin" } },
      },
      post: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Tạo phiên bản System Prompt mới (tự tăng version & kích hoạt)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["mode", "content"],
                properties: {
                  mode: { type: "string", enum: ["owner", "guest"] },
                  content: { type: "string" },
                  activate: { type: "boolean", default: true },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã lưu phiên bản System Prompt mới" }, 403: { description: "Chỉ dành cho Admin" } },
      },
    },
    "/api/ai/training/prompts/{id}/activate": {
      patch: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Kích hoạt một phiên bản System Prompt cụ thể",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã kích hoạt phiên bản prompt" }, 404: { description: "Không tìm thấy prompt" } },
      },
    },
    "/api/ai/training/knowledge": {
      get: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Liệt kê Kho tri thức cưới hỏi RAG (ai_knowledge_docs — EW-91)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "mode", in: "query", schema: { type: "string", enum: ["all", "owner", "guest"] } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: { 200: { description: "Danh sách tài liệu tri thức RAG" } },
      },
      post: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Bổ sung tài liệu mới vào Kho tri thức cưới hỏi",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["title", "content"],
                properties: {
                  title: { type: "string" },
                  category: { type: "string", default: "faq" },
                  mode: { type: "string", enum: ["all", "owner", "guest"], default: "all" },
                  keywords: { type: "string" },
                  content: { type: "string" },
                  is_active: { type: "boolean", default: true },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã tạo tài liệu tri thức mới" } },
      },
    },
    "/api/ai/training/knowledge/{id}": {
      patch: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Cập nhật nội dung hoặc bật/tắt tài liệu tri thức RAG",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã cập nhật tài liệu tri thức" } },
      },
      delete: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Xóa tài liệu khỏi Kho tri thức cưới hỏi",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa tài liệu tri thức" } },
      },
    },
    "/api/ai/training/search": {
      post: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Kiểm thử truy xuất RAG theo câu hỏi mẫu",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["query"],
                properties: {
                  query: { type: "string" },
                  mode: { type: "string", enum: ["owner", "guest"], default: "owner" },
                  limit: { type: "integer", default: 5 },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Các đoạn tri thức khớp và điểm liên quan" } },
      },
    },
    "/api/ai/training/export-jsonl": {
      get: {
        tags: ["AI Chatbot"],
        summary: "[Admin] Xuất tập dữ liệu hội thoại & tri thức cưới hỏi dạng JSONL đã che PII (EW-91)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "mode", in: "query", schema: { type: "string", enum: ["all", "owner", "guest"], default: "all" } },
          { name: "includeKnowledge", in: "query", schema: { type: "boolean", default: true } },
          { name: "includeConversations", in: "query", schema: { type: "boolean", default: true } },
          { name: "limit", in: "query", schema: { type: "integer", default: 100 } },
        ],
        responses: { 200: { description: "Dữ liệu JSONL chuẩn fine-tuning cùng số lượng mẫu" } },
      },
    },
    "/api/gifts/public/{slug}": {
      get: {
        tags: ["Gifts"],
        summary: "Lấy Hộp quà mừng VietQR công khai & lời chúc đã xác nhận theo slug (không lộ số tiền mừng)",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Danh sách tài khoản VietQR đang bật & lời chúc công khai" },
          404: { description: "Không tìm thấy hồ sơ đám cưới" },
        },
      },
      post: {
        tags: ["Gifts"],
        summary: "Khách mời gửi lời chúc & khai báo chuyển khoản mừng cưới (trạng thái pending chờ xác nhận)",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["giver_name"],
                properties: {
                  giver_name: { type: "string" },
                  amount: { type: "number", minimum: 0, default: 0 },
                  message: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Gửi lời chúc & ghi nhận mừng cưới thành công" },
          403: { description: "Hộp quà mừng VietQR đang tạm đóng" },
        },
      },
    },
    "/api/gifts": {
      get: {
        tags: ["Gifts"],
        summary: "Lấy Sổ vàng mừng cưới (gifts), tài khoản VietQR (accounts) và tổng hợp (summary)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["pending", "confirmed"] } },
          { name: "search", in: "query", schema: { type: "string" } },
        ],
        responses: { 200: { description: "Danh sách khoản mừng, tài khoản VietQR & thống kê" } },
      },
      post: {
        tags: ["Gifts"],
        summary: "Ghi nhận khoản mừng cưới mới vào Sổ vàng (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "giver_name"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  guest_id: { type: "string", format: "uuid", nullable: true },
                  giver_name: { type: "string" },
                  amount: { type: "number", minimum: 0, default: 0 },
                  message: { type: "string" },
                  status: { type: "string", enum: ["pending", "confirmed"], default: "confirmed" },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Ghi nhận khoản mừng thành công" } },
      },
    },
    "/api/gifts/{id}": {
      patch: {
        tags: ["Gifts"],
        summary: "Cập nhật trạng thái (pending/confirmed), số tiền hoặc lời chúc của khoản mừng",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật khoản mừng thành công" } },
      },
      delete: {
        tags: ["Gifts"],
        summary: "Xoá một khoản mừng cưới khỏi Sổ vàng",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xoá khoản mừng cưới" } },
      },
    },
    "/api/gifts/accounts": {
      put: {
        tags: ["Gifts"],
        summary: "Tạo hoặc cập nhật tài khoản ngân hàng nhận mừng cưới VietQR",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "bank_code", "account_number", "account_name"],
                properties: {
                  id: { type: "string", format: "uuid", nullable: true },
                  wedding_id: { type: "string", format: "uuid" },
                  bank_code: { type: "string", example: "VCB" },
                  account_number: { type: "string", example: "1028472918" },
                  account_name: { type: "string", example: "NGUYEN MINH ANH" },
                  is_enabled: { type: "boolean", default: true },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Đã lưu tài khoản VietQR" } },
      },
      post: {
        tags: ["Gifts"],
        summary: "Thêm tài khoản ngân hàng VietQR mới (kiểm tra hạn mức gói Free=1 / Pro=2 / VIP=không giới hạn)",
        security: [{ bearerAuth: [] }],
        responses: {
          201: { description: "Đã thêm tài khoản VietQR" },
          403: { description: "Vượt giới hạn số tài khoản VietQR theo gói dịch vụ" },
        },
      },
    },
    "/api/gifts/accounts/{accountId}": {
      delete: {
        tags: ["Gifts"],
        summary: "Xoá một tài khoản ngân hàng VietQR",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "accountId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xoá tài khoản VietQR" } },
      },
    },
    "/api/subscriptions/plans": {
      get: {
        tags: ["Subscriptions"],
        summary: "Lấy bảng giá gói dịch vụ EverWedding (Free / Pro / VIP), chu kỳ & mã ưu đãi (hỗ trợ song ngữ vi/en)",
        parameters: [
          { name: "lang", in: "query", schema: { type: "string", enum: ["vi", "en"], default: "vi" } },
        ],
        responses: { 200: { description: "Bảng giá gói dịch vụ & hạn mức tính năng" } },
      },
    },
    "/api/subscriptions/me": {
      get: {
        tags: ["Subscriptions"],
        summary: "Xem gói dịch vụ hiện tại (kèm limits) và lịch sử đơn nâng cấp của tài khoản",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Thông tin gói đang hoạt động & danh sách đơn hàng" } },
      },
    },
    "/api/subscriptions/free": {
      post: {
        tags: ["Subscriptions"],
        summary: "Kích hoạt Gói Cơ Bản (Free) — không hạ cấp nếu đang có gói Pro/VIP hoạt động",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Thông tin gói dịch vụ sau kích hoạt" } },
      },
    },
    "/api/subscriptions/orders": {
      post: {
        tags: ["Subscriptions"],
        summary: "Tạo đơn nâng cấp gói Pro/VIP kèm mã giảm giá & ảnh chuyển khoản VietQR",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["planId"],
                properties: {
                  planId: { type: "string", enum: ["pro", "vip"] },
                  cycleId: { type: "string", enum: ["event", "lifetime"], default: "event" },
                  promoCode: { type: "string", nullable: true, example: "MUACUOI25" },
                  weddingId: { type: "string", format: "uuid", nullable: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tạo đơn hàng thành công kèm qr_url VietQR" },
          400: { description: "Gói hoặc mã ưu đãi không hợp lệ" },
        },
      },
    },
    "/api/subscriptions/orders/{id}/confirm": {
      post: {
        tags: ["Subscriptions"],
        summary: "Xác nhận thanh toán đơn hàng & kích hoạt gói Pro/VIP ngay lập tức (atomic transaction)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Thanh toán & kích hoạt gói thành công" },
          404: { description: "Không tìm thấy đơn hàng hợp lệ" },
        },
      },
    },
    "/api/vendors/categories": {
      get: {
        tags: ["Vendors"],
        summary: "Lấy danh mục dịch vụ cưới (tự khởi tạo 8 danh mục chuẩn nếu DB trống)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Danh sách danh mục dịch vụ" } },
      },
      post: {
        tags: ["Vendors"],
        summary: "Tạo danh mục dịch vụ mới",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string", maxLength: 100 },
                  icon: { type: "string", maxLength: 50 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tạo danh mục dịch vụ thành công" },
          409: { description: "Trùng tên danh mục dịch vụ" },
        },
      },
    },
    "/api/vendors/summary": {
      get: {
        tags: ["Vendors"],
        summary: "Thống kê tổng quan nhà cung cấp, giá trị hợp đồng, đã cọc/thanh toán & khoản đến hạn",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Báo cáo tổng quan nhà cung cấp" } },
      },
    },
    "/api/vendors/reminders": {
      get: {
        tags: ["Vendors"],
        summary: "Danh sách nhắc hạn thanh toán & đặt cọc nhà cung cấp (overdue, due_today, urgent, upcoming)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "days", in: "query", schema: { type: "integer", default: 14, minimum: 1, maximum: 365 } },
          { name: "include_overdue", in: "query", schema: { type: "boolean", default: true } },
        ],
        responses: {
          200: {
            description: "Danh sách nhắc hạn thanh toán/đặt cọc",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: { type: "string" },
                    data: {
                      type: "object",
                      properties: {
                        totalReminders: { type: "integer" },
                        overdueCount: { type: "integer" },
                        dueTodayCount: { type: "integer" },
                        urgentCount: { type: "integer" },
                        upcomingCount: { type: "integer" },
                        totalRemainingDue: { type: "number" },
                        reminders: {
                          type: "array",
                          items: { $ref: "#/components/schemas/VendorPaymentReminder" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/api/vendors/reminders/notify": {
      post: {
        tags: ["Vendors"],
        summary: "Quét và tạo thông báo nhắc hạn thanh toán/đặt cọc vào bảng notifications (chống trùng)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  days: { type: "integer", default: 7, minimum: 1, maximum: 365 },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Đã xử lý & tạo thông báo nhắc hạn" } },
      },
    },
    "/api/vendors": {
      get: {
        tags: ["Vendors"],
        summary: "Danh sách nhà cung cấp của đám cưới (lọc danh mục, trạng thái, tìm kiếm & phân trang)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "service_category_id", in: "query", schema: { type: "string", format: "uuid" } },
          {
            name: "status",
            in: "query",
            schema: { type: "string", enum: ["considering", "contacted", "booked", "completed", "cancelled"] },
          },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 20 } },
        ],
        responses: { 200: { description: "Danh sách nhà cung cấp kèm hợp đồng & tiến độ thanh toán" } },
      },
      post: {
        tags: ["Vendors"],
        summary: "Thêm nhà cung cấp mới (hỗ trợ đính kèm hợp đồng, validate SĐT & email)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "name"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  service_category_id: { type: "string", format: "uuid", nullable: true },
                  name: { type: "string", maxLength: 255 },
                  phone: { type: "string", nullable: true },
                  email: { type: "string", format: "email", nullable: true },
                  address: { type: "string", nullable: true },
                  note: { type: "string", nullable: true },
                  status: {
                    type: "string",
                    enum: ["considering", "contacted", "booked", "completed", "cancelled"],
                    default: "considering",
                  },
                  contract: { $ref: "#/components/schemas/VendorContract" },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Thêm nhà cung cấp thành công" } },
      },
    },
    "/api/vendors/{id}": {
      get: {
        tags: ["Vendors"],
        summary: "Chi tiết nhà cung cấp, hợp đồng, lịch thanh toán & công việc liên quan",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Thông tin chi tiết nhà cung cấp" } },
      },
      patch: {
        tags: ["Vendors"],
        summary: "Cập nhật thông tin nhà cung cấp (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật thành công" } },
      },
      delete: {
        tags: ["Vendors"],
        summary: "Xoá nhà cung cấp (tự động gỡ liên kết vendor_id trên expenses & tasks)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Xoá nhà cung cấp thành công" } },
      },
    },
    "/api/vendors/{id}/contract": {
      put: {
        tags: ["Vendors"],
        summary: "Tạo hoặc cập nhật thông tin hợp đồng của nhà cung cấp (tự chuyển booked khi ký)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/VendorContract" },
            },
          },
        },
        responses: { 200: { description: "Lưu hợp đồng thành công" } },
      },
    },
    "/api/vendors/{id}/payments": {
      get: {
        tags: ["Vendors"],
        summary: "Lấy lịch các đợt đặt cọc / thanh toán gắn với nhà cung cấp",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Danh sách đợt thanh toán của nhà cung cấp" } },
      },
      post: {
        tags: ["Vendors"],
        summary: "Tạo đợt đặt cọc/thanh toán cho nhà cung cấp (đồng bộ trực tiếp bảng expenses & cảnh báo ngân sách)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["title"],
                properties: {
                  category_id: { type: "string", format: "uuid", nullable: true },
                  title: { type: "string", maxLength: 255 },
                  estimated_amount: { type: "number", minimum: 0 },
                  actual_amount: { type: "number", minimum: 0 },
                  paid_amount: { type: "number", minimum: 0 },
                  due_date: { type: "string", format: "date", nullable: true },
                  payment_status: { type: "string", enum: ["unpaid", "deposit", "paid"] },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Tạo đợt thanh toán thành công kèm budgetAlerts" } },
      },
    },
    "/api/vendors/payments/{expenseId}": {
      patch: {
        tags: ["Vendors"],
        summary: "Cập nhật tiến độ đặt cọc/thanh toán & hạn thanh toán của một đợt chi nhà cung cấp",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "expenseId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật đợt thanh toán thành công kèm budgetAlerts" } },
      },
    },
    "/api/tasks/templates": {
      get: {
        tags: ["Tasks"],
        summary: "Lấy danh sách mẫu Checklist công việc theo 6 mốc thời gian cưới (12m, 6m, 3m, 1m, 1w, wedding_day)",
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: "Danh sách mẫu checklist chuẩn Việt Nam (tự động khởi tạo nếu DB chưa có)",
          },
        },
      },
    },
    "/api/tasks/summary": {
      get: {
        tags: ["Tasks"],
        summary: "Thống kê tiến độ Checklist theo mốc thời gian, nhóm công việc, quá hạn & sắp đến hạn",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: {
            description: "Báo cáo tổng quan tiến độ công việc",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/TaskSummary" },
              },
            },
          },
        },
      },
    },
    "/api/tasks/init": {
      post: {
        tags: ["Tasks"],
        summary: "Tự động khởi tạo danh sách Checklist từ mẫu & tính hạn chót (due_date) theo ngày cưới",
        description:
          "Sinh các công việc từ task_templates / task_template_items theo công thức due_date = wedding_date + offset_days (idempotent: bỏ qua các tiêu đề đã tồn tại).",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  milestones: {
                    type: "array",
                    items: {
                      type: "string",
                      enum: ["12m", "6m", "3m", "1m", "1w", "wedding_day"],
                    },
                  },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Khởi tạo checklist thành công kèm summary mới nhất" },
          403: { description: "Viewer hoặc người ngoài không có quyền khởi tạo" },
        },
      },
    },
    "/api/tasks": {
      get: {
        tags: ["Tasks"],
        summary: "Danh sách công việc Checklist (lọc theo trạng thái, ưu tiên, nhóm, mốc thời gian, người phụ trách, NCC, từ khoá)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["todo", "in_progress", "done"] } },
          { name: "priority", in: "query", schema: { type: "string", enum: ["low", "medium", "high"] } },
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "assignee_id", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "vendor_id", in: "query", schema: { type: "string", format: "uuid" } },
          {
            name: "milestone",
            in: "query",
            schema: {
              type: "string",
              enum: ["12m", "6m", "3m", "1m", "1w", "wedding_day", "unscheduled"],
            },
          },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 100 } },
        ],
        responses: { 200: { description: "Danh sách công việc & phân trang" } },
      },
      post: {
        tags: ["Tasks"],
        summary: "Thêm công việc Checklist mới (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "title"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  assignee_id: { type: "string", format: "uuid", nullable: true },
                  vendor_id: { type: "string", format: "uuid", nullable: true },
                  title: { type: "string", maxLength: 255 },
                  description: { type: "string", nullable: true },
                  due_date: { type: "string", format: "date", nullable: true },
                  priority: { type: "string", enum: ["low", "medium", "high"], default: "medium" },
                  status: { type: "string", enum: ["todo", "in_progress", "done"], default: "todo" },
                  category: { type: "string", maxLength: 50, nullable: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Tạo công việc thành công" },
          400: { description: "Người phụ trách hoặc nhà cung cấp không hợp lệ" },
          403: { description: "Không có quyền chỉnh sửa" },
        },
      },
    },
    "/api/tasks/{id}": {
      get: {
        tags: ["Tasks"],
        summary: "Chi tiết một công việc Checklist",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Thông tin công việc" },
          404: { description: "Không tìm thấy công việc" },
        },
      },
      patch: {
        tags: ["Tasks"],
        summary: "Cập nhật thông tin hoặc trạng thái (todo/in_progress/done) công việc",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật công việc thành công" } },
      },
      delete: {
        tags: ["Tasks"],
        summary: "Xoá một công việc khỏi Checklist",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xoá công việc" } },
      },
    },
    "/api/albums/public/{slug}": {
      get: {
        tags: ["Albums"],
        summary: "Xem danh sách Album cưới công khai (chỉ trả về ảnh đã kiểm duyệt is_approved = true)",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Danh sách album & ảnh đã được phê duyệt" },
          404: { description: "Không tìm thấy hồ sơ đám cưới" },
        },
      },
    },
    "/api/albums/public/{slug}/{albumId}/photos": {
      post: {
        tags: ["Albums"],
        summary: "Khách mời tải ảnh kỷ niệm lên Cloudinary vào Album (mặc định is_approved = false chờ kiểm duyệt)",
        description:
          "Hỗ trợ tải ảnh trực tiếp lên Cloudinary (JPG/PNG/WEBP/GIF tối đa 5MB), có thể kèm invite_token để gắn tên khách mời. Tự động tạo thông báo PHOTO_PENDING_APPROVAL cho chủ sự kiện.",
        parameters: [
          { name: "slug", in: "path", required: true, schema: { type: "string" } },
          { name: "albumId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                required: ["image"],
                properties: {
                  image: { type: "string", format: "binary" },
                  caption: { type: "string", maxLength: 255 },
                  invite_token: { type: "string", maxLength: 64 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Đã tải ảnh lên hàng đợi chờ duyệt" },
          400: { description: "Thiếu file ảnh hoặc sai định dạng" },
          404: { description: "Không tìm thấy sự kiện hoặc album" },
        },
      },
    },
    "/api/albums/public/photos/{photoId}/report": {
      post: {
        tags: ["Albums"],
        summary: "Khách mời báo cáo ảnh không phù hợp (tạo photo_reports & gửi thông báo PHOTO_REPORTED)",
        parameters: [
          { name: "photoId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["reason"],
                properties: {
                  reporter_name: { type: "string", maxLength: 255 },
                  reason: { type: "string", minLength: 3, maxLength: 255 },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Đã ghi nhận báo cáo ảnh" },
          404: { description: "Không tìm thấy ảnh công khai" },
        },
      },
    },
    "/api/albums": {
      get: {
        tags: ["Albums"],
        summary: "Danh sách Album ảnh của đám cưới (kèm thống kê tổng ảnh, ảnh chờ duyệt, báo cáo mở)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Danh sách album & tổng hợp thống kê" } },
      },
      post: {
        tags: ["Albums"],
        summary: "Tạo Album ảnh mới (owner/editor/admin)",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["wedding_id", "title"],
                properties: {
                  wedding_id: { type: "string", format: "uuid" },
                  title: { type: "string", maxLength: 255 },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Tạo album thành công" } },
      },
    },
    "/api/albums/{id}": {
      get: {
        tags: ["Albums"],
        summary: "Chi tiết Album ảnh (lọc status: all / approved / pending)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["all", "approved", "pending"], default: "all" } },
        ],
        responses: { 200: { description: "Chi tiết album & danh sách ảnh" } },
      },
      patch: {
        tags: ["Albums"],
        summary: "Đổi tên Album ảnh",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Cập nhật album thành công" } },
      },
      delete: {
        tags: ["Albums"],
        summary: "Xoá Album ảnh & tự động dọn ảnh tương ứng trên Cloudinary",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xoá album & dọn tài nguyên Cloudinary" } },
      },
    },
    "/api/albums/{id}/photos": {
      post: {
        tags: ["Albums"],
        summary: "Cặp đôi/Editor tải ảnh lên Cloudinary vào Album (mặc định is_approved = true) hoặc gắn URL có sẵn",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object",
                properties: {
                  image: { type: "string", format: "binary" },
                  url: { type: "string", format: "uri" },
                  caption: { type: "string", maxLength: 255 },
                  is_approved: { type: "boolean", default: true },
                },
              },
            },
          },
        },
        responses: {
          201: { description: "Thêm ảnh vào album thành công" },
          400: { description: "Thiếu ảnh hoặc URL không hợp lệ" },
        },
      },
    },
    "/api/albums/moderation/queue": {
      get: {
        tags: ["Albums"],
        summary: "Hàng đợi kiểm duyệt ảnh (lọc pending / reported / all)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "filter", in: "query", schema: { type: "string", enum: ["pending", "reported", "all"], default: "all" } },
        ],
        responses: { 200: { description: "Danh sách ảnh trong hàng đợi kiểm duyệt" } },
      },
    },
    "/api/albums/photos/{photoId}/moderate": {
      patch: {
        tags: ["Albums"],
        summary: "Duyệt hiển thị (is_approved: true) hoặc ẩn ảnh (is_approved: false) & ghi vết MODERATE_PHOTO",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "photoId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["is_approved"],
                properties: {
                  is_approved: { type: "boolean" },
                  caption: { type: "string", maxLength: 255, nullable: true },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Cập nhật trạng thái kiểm duyệt ảnh thành công" } },
      },
    },
    "/api/albums/photos/{photoId}": {
      delete: {
        tags: ["Albums"],
        summary: "Xoá vĩnh viễn ảnh khỏi Album & dọn tệp tương ứng trên Cloudinary",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "photoId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xoá ảnh thành công" } },
      },
    },
    "/api/albums/reports": {
      get: {
        tags: ["Albums"],
        summary: "Danh sách báo cáo ảnh vi phạm của đám cưới (lọc theo open / resolved / dismissed)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "wedding_id", in: "query", required: true, schema: { type: "string", format: "uuid" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["open", "resolved", "dismissed"] } },
        ],
        responses: { 200: { description: "Danh sách báo cáo vi phạm" } },
      },
    },
    "/api/albums/reports/{reportId}": {
      patch: {
        tags: ["Albums"],
        summary: "Xử lý báo cáo ảnh vi phạm (resolved/dismissed, hỗ trợ hidePhoto hoặc deletePhoto + dọn Cloudinary)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "reportId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status"],
                properties: {
                  status: { type: "string", enum: ["resolved", "dismissed"] },
                  hidePhoto: { type: "boolean", default: false },
                  deletePhoto: { type: "boolean", default: false },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Đã xử lý báo cáo vi phạm" } },
      },
    },
    "/api/admin/overview": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Thống kê tổng quan toàn hệ thống (KPIs, xu hướng 7 ngày, đơn hàng & đám cưới mới nhất)",
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: "Báo cáo tổng quan quản trị",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AdminOverview" },
              },
            },
          },
          403: { description: "Chỉ dành cho Quản trị viên" },
        },
      },
    },
    "/api/admin/users": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Danh sách người dùng (lọc vai trò, trạng thái hoạt động/khóa, tìm kiếm & phân trang)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "role", in: "query", schema: { type: "string", enum: ["all", "couple", "guest", "admin"] } },
          { name: "status", in: "query", schema: { type: "string", enum: ["all", "active", "locked"] } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 12, maximum: 50 } },
        ],
        responses: { 200: { description: "Danh sách người dùng & phân trang" } },
      },
    },
    "/api/admin/users/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "[Admin] Cập nhật vai trò RBAC hoặc khóa/mở khóa tài khoản (chống tự khóa/tự hạ quyền, ghi ADMIN_UPDATE_USER)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  role: { type: "string", enum: ["couple", "guest", "admin"] },
                  is_active: { type: "boolean" },
                },
              },
            },
          },
        },
        responses: {
          200: { description: "Cập nhật người dùng thành công" },
          400: { description: "Không thể tự khóa hoặc tự hạ quyền Admin" },
          404: { description: "Không tìm thấy người dùng" },
        },
      },
    },
    "/api/admin/weddings": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Giám sát toàn bộ sự kiện đám cưới trên hệ thống",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["all", "draft", "active", "completed"] } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 10, maximum: 50 } },
        ],
        responses: { 200: { description: "Danh sách sự kiện đám cưới & thống kê đếm" } },
      },
    },
    "/api/admin/orders": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Danh sách đơn nâng cấp gói Pro/VIP qua VietQR & tổng doanh thu",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["all", "pending", "paid", "rejected"] } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 12 } },
        ],
        responses: { 200: { description: "Danh sách đơn hàng & thống kê doanh thu" } },
      },
    },
    "/api/admin/orders/{id}/approve": {
      post: {
        tags: ["Admin"],
        summary: "[Admin] Duyệt đơn nâng cấp VietQR, kích hoạt gói cước & ghi ADMIN_APPROVE_ORDER",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: { description: "Đã duyệt đơn và kích hoạt gói cước" },
          400: { description: "Đơn đã duyệt trước đó" },
          404: { description: "Không tìm thấy đơn hàng" },
        },
      },
    },
    "/api/admin/orders/{id}/reject": {
      post: {
        tags: ["Admin"],
        summary: "[Admin] Từ chối đơn nâng cấp đang chờ duyệt & ghi ADMIN_REJECT_ORDER",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { reason: { type: "string", maxLength: 255 } },
              },
            },
          },
        },
        responses: { 200: { description: "Đã từ chối đơn hàng" } },
      },
    },
    "/api/admin/ai-ops": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Giám sát vận hành AI (Kill-Switch, chi phí LLM, hạn mức token ngày, phân bổ theo model & Tool Calling)",
        security: [{ bearerAuth: [] }],
        responses: {
          200: {
            description: "Thông số vận hành AI Ops",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AdminAiOps" },
              },
            },
          },
        },
      },
    },
    "/api/admin/ai-ops/settings": {
      patch: {
        tags: ["Admin"],
        summary: "[Admin] Bật/tắt khẩn cấp Chatbot AI (Kill-Switch HTTP 503), đặt trần ngân sách tháng & hạn mức token ngày",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  enabled: { type: "boolean" },
                  monthlyBudgetVnd: { type: "number", minimum: 0 },
                  dailyTokenLimit: { type: "integer", minimum: 0 },
                  reason: { type: "string", maxLength: 255 },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Đã lưu cấu hình AI & ghi ADMIN_UPDATE_AI_SETTINGS" } },
      },
    },
    "/api/admin/photo-reports": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Hàng đợi báo cáo ảnh vi phạm trên toàn hệ thống",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "status", in: "query", schema: { type: "string", enum: ["all", "open", "resolved", "dismissed"] } },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 12 } },
        ],
        responses: { 200: { description: "Danh sách báo cáo ảnh vi phạm" } },
      },
    },
    "/api/admin/photo-reports/{id}/resolve": {
      post: {
        tags: ["Admin"],
        summary: "[Admin] Xử lý báo cáo ảnh vi phạm (hide_photo, delete_photo + dọn Cloudinary, dismiss)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["action"],
                properties: {
                  action: { type: "string", enum: ["hide_photo", "delete_photo", "dismiss"] },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Đã xử lý báo cáo ảnh & ghi audit_logs" } },
      },
    },
    "/api/admin/audit-logs": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Tra cứu nhật ký hệ thống (audit_logs) theo hành động, đối tượng, khoảng thời gian, người thực hiện & từ khóa",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "action", in: "query", schema: { type: "string" } },
          { name: "entityType", in: "query", schema: { type: "string" } },
          { name: "actorId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "entityId", in: "query", schema: { type: "string", format: "uuid" } },
          { name: "range", in: "query", schema: { type: "string", enum: ["all", "24h", "7d", "30d"], default: "all" } },
          { name: "from", in: "query", schema: { type: "string", format: "date-time" } },
          { name: "to", in: "query", schema: { type: "string", format: "date-time" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 15, maximum: 100 } },
        ],
        responses: { 200: { description: "Danh sách audit_logs kèm bộ đếm bộ lọc & phân trang" } },
      },
    },
    "/api/admin/audit-logs/export": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Xuất nhật ký audit_logs dạng tệp CSV (UTF-8 BOM, chống CSV Formula Injection)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "action", in: "query", schema: { type: "string" } },
          { name: "entityType", in: "query", schema: { type: "string" } },
          { name: "range", in: "query", schema: { type: "string", enum: ["all", "24h", "7d", "30d"] } },
          { name: "limit", in: "query", schema: { type: "integer", default: 500, maximum: 1000 } },
        ],
        responses: {
          200: {
            description: "Tệp CSV chứa các bản ghi audit_logs",
            content: { "text/csv": { schema: { type: "string" } } },
          },
        },
      },
    },
    "/api/admin/audit-logs/{id}": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Xem chi tiết một bản ghi nhật ký hệ thống (old_value / new_value)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: {
          200: {
            description: "Chi tiết bản ghi audit_logs",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/AuditLog" },
              },
            },
          },
          404: { description: "Không tìm thấy bản ghi" },
        },
      },
    },
    "/api/admin/feedbacks": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Hộp thư góp ý người dùng (lọc theo trạng thái open/resolved & chuyên mục)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "status", in: "query", schema: { type: "string", enum: ["all", "open", "resolved"] } },
          { name: "category", in: "query", schema: { type: "string" } },
          { name: "search", in: "query", schema: { type: "string" } },
          { name: "page", in: "query", schema: { type: "integer", default: 1 } },
          { name: "limit", in: "query", schema: { type: "integer", default: 12 } },
        ],
        responses: { 200: { description: "Danh sách góp ý người dùng" } },
      },
    },
    "/api/admin/feedbacks/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "[Admin] Cập nhật trạng thái xử lý góp ý & ghi chú quản trị",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["status"],
                properties: {
                  status: { type: "string", enum: ["open", "resolved"] },
                  admin_note: { type: "string", maxLength: 1000 },
                },
              },
            },
          },
        },
        responses: { 200: { description: "Đã cập nhật trạng thái góp ý" } },
      },
    },
    "/api/admin/invitation-templates": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Liệt kê kho mẫu thiệp cưới (Master Data)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Danh sách mẫu thiệp cưới" } },
      },
      post: {
        tags: ["Admin"],
        summary: "[Admin] Thêm mẫu thiệp cưới mới",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string" },
                  preview_url: { type: "string" },
                  layout_config: { type: "object", additionalProperties: true },
                  is_active: { type: "boolean", default: true },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã thêm mẫu thiệp mới" } },
      },
    },
    "/api/admin/invitation-templates/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "[Admin] Cập nhật thông tin hoặc trạng thái hiển thị mẫu thiệp cưới",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã cập nhật mẫu thiệp" } },
      },
      delete: {
        tags: ["Admin"],
        summary: "[Admin] Xóa mẫu thiệp cưới (chặn xóa nếu đang có thiệp sử dụng)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa mẫu thiệp" } },
      },
    },
    "/api/admin/budget-templates": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Liệt kê bộ hạng mục ngân sách mẫu (budget_category_templates)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Danh sách hạng mục ngân sách mẫu & tổng %" } },
      },
      post: {
        tags: ["Admin"],
        summary: "[Admin] Thêm hạng mục ngân sách mẫu mới",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "suggested_percent"],
                properties: {
                  name: { type: "string", maxLength: 100 },
                  suggested_percent: { type: "number", minimum: 0, maximum: 100 },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã thêm hạng mục ngân sách mẫu" } },
      },
    },
    "/api/admin/budget-templates/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "[Admin] Cập nhật tên hoặc tỷ lệ đề xuất hạng mục ngân sách mẫu",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã cập nhật hạng mục ngân sách mẫu" } },
      },
      delete: {
        tags: ["Admin"],
        summary: "[Admin] Xóa hạng mục ngân sách mẫu",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa hạng mục ngân sách mẫu" } },
      },
    },
    "/api/admin/task-templates": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Liệt kê bộ mẫu Checklist công việc theo mốc thời gian",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Danh sách bộ mẫu checklist" } },
      },
      post: {
        tags: ["Admin"],
        summary: "[Admin] Tạo bộ mẫu Checklist công việc mới",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name", "milestone"],
                properties: {
                  name: { type: "string", maxLength: 255 },
                  milestone: { type: "string", enum: ["12m", "6m", "3m", "1m", "1w", "wedding_day"] },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã tạo bộ mẫu checklist" } },
      },
    },
    "/api/admin/task-templates/{id}": {
      delete: {
        tags: ["Admin"],
        summary: "[Admin] Xóa bộ mẫu Checklist công việc",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa bộ mẫu checklist" } },
      },
    },
    "/api/admin/task-templates/{id}/items": {
      post: {
        tags: ["Admin"],
        summary: "[Admin] Thêm đầu việc mẫu vào bộ Checklist",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["title", "offset_days"],
                properties: {
                  title: { type: "string", maxLength: 255 },
                  offset_days: { type: "integer", minimum: -730, maximum: 365 },
                  category: { type: "string", maxLength: 50 },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã thêm đầu việc mẫu" } },
      },
    },
    "/api/admin/task-template-items/{itemId}": {
      delete: {
        tags: ["Admin"],
        summary: "[Admin] Xóa đầu việc mẫu khỏi bộ Checklist",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "itemId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa đầu việc mẫu" } },
      },
    },
    "/api/admin/service-categories": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Liệt kê danh mục dịch vụ nhà cung cấp (Master Data)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Danh sách danh mục dịch vụ" } },
      },
      post: {
        tags: ["Admin"],
        summary: "[Admin] Thêm danh mục dịch vụ cưới mới",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["name"],
                properties: {
                  name: { type: "string", maxLength: 100 },
                  icon: { type: "string", maxLength: 50 },
                },
              },
            },
          },
        },
        responses: { 201: { description: "Đã thêm danh mục dịch vụ" } },
      },
    },
    "/api/admin/service-categories/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "[Admin] Cập nhật danh mục dịch vụ cưới",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã cập nhật danh mục dịch vụ" } },
      },
      delete: {
        tags: ["Admin"],
        summary: "[Admin] Xóa danh mục dịch vụ cưới (chặn nếu đang có nhà cung cấp sử dụng)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
        ],
        responses: { 200: { description: "Đã xóa danh mục dịch vụ" } },
      },
    },
    "/api/admin/settings": {
      get: {
        tags: ["Admin"],
        summary: "[Admin] Danh sách cấu hình hệ thống (system_settings)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "Danh sách cặp key/value cấu hình hệ thống" } },
      },
    },
    "/api/admin/settings/{key}": {
      put: {
        tags: ["Admin"],
        summary: "[Admin] Tạo mới hoặc cập nhật một khóa cấu hình hệ thống & ghi ADMIN_UPSERT_SETTING",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "key", in: "path", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["value"],
                properties: { value: { type: "string", maxLength: 255 } },
              },
            },
          },
        },
        responses: { 200: { description: "Đã lưu cấu hình hệ thống" } },
      },
      delete: {
        tags: ["Admin"],
        summary: "[Admin] Xóa khóa cấu hình hệ thống (chặn xóa các khóa cốt lõi maintenance_mode, ai_chatbot_enabled, ai_monthly_budget_vnd, llm_daily_token_limit)",
        security: [{ bearerAuth: [] }],
        parameters: [
          { name: "key", in: "path", required: true, schema: { type: "string" } },
        ],
        responses: {
          200: { description: "Đã xóa khóa cấu hình" },
          400: { description: "Không thể xóa khóa hệ thống cốt lõi" },
        },
      },
    },
  },
};

export default swaggerSpec;
